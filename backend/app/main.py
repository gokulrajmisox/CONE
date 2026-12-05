import asyncio
import json
import logging
import os
import re
from collections import defaultdict
from contextlib import asynccontextmanager
from dataclasses import dataclass
from time import monotonic
from typing import Annotated

from dotenv import load_dotenv
from anyio import CancelScope
from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.pool import AsyncAdaptedQueuePool
from sqlalchemy.ext.asyncio import async_sessionmaker

from . import database as d
from .profiling import IngestionProbe, attach, measurements, phase
from .services import digest


def integer(name, default, minimum, maximum):
    value = int(os.getenv(name, str(default)))
    if not minimum <= value <= maximum:
        raise ValueError(f"Invalid {name}")
    return value


@asynccontextmanager
async def lifespan(app):
    load_dotenv()
    app.state.heartbeat = integer("HEARTBEAT_SECONDS", 20, 5, 300)
    app.state.retention = integer("EVENT_RETENTION_DAYS", 30, 1, 365)
    dsn = os.getenv("DATABASE_URL")
    size = integer("DB_POOL_SIZE", 10, 1, 50)
    overflow = integer("DB_MAX_OVERFLOW", 0, 0, 50)
    warm = min(size, integer("DB_POOL_WARM", 10, 0, 50))
    engine = d.engine_for(dsn, size, overflow) if dsn else None
    app.state.db = async_sessionmaker(engine, expire_on_commit=False) if engine else None
    if engine and app.state.profile_ingestion:
        attach(engine)
    app.state.stream_slots = asyncio.Semaphore(64)
    try:
        if engine and warm and isinstance(engine.pool, AsyncAdaptedQueuePool):
            # Lease concurrently so each task opens a distinct retained connection.
            opened = await asyncio.gather(*(engine.connect() for _ in range(warm)), return_exceptions=True)
            await asyncio.gather(*(conn.close() for conn in opened if not isinstance(conn, BaseException)))
            if any(isinstance(conn, BaseException) for conn in opened):
                logging.getLogger(__name__).warning("Database pool warmup incomplete")
        yield
    finally:
        if engine:
            await engine.dispose()


bearer = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class Principal:
    subject: str
    workspace: str
    role: str


async def db_session(request: Request):
    if request.app.state.db is None:
        raise HTTPException(503, "database_unconfigured")
    async with session_scope(request.app.state.db) as session:
        yield session


@asynccontextmanager
async def session_scope(factory):
    session = factory()
    try:
        yield session
    finally:
        with CancelScope(shield=True):
            await session.close()


Db = Annotated[object, Depends(db_session, scope="function")]
Token = Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]


def token_hash(token, prefix):
    if token is None or not re.fullmatch(prefix + r"[A-Za-z0-9_-]{43}", token.credentials):
        raise HTTPException(401, "invalid_credential", headers={"WWW-Authenticate": "Bearer"})
    return digest(token.credentials)


async def dashboard(request: Request, token: Token, db: Db):
    hashed = token_hash(token, "fgd_")
    workspace = request.headers.get("x-workspace-id", "")
    if not re.fullmatch(r"[a-f0-9]{32}", workspace):
        raise HTTPException(400, "workspace_required")
    result = await db.execute(select(d.users.c.id, d.memberships.c.role)
                              .join(d.memberships, d.memberships.c.user_id == d.users.c.id)
                              .where(d.users.c.token_hash == hashed, ~d.users.c.revoked,
                                     d.memberships.c.workspace_id == workspace))
    row = result.first()
    if not row:
        raise HTTPException(403, "workspace_access_denied")
    return Principal(row.id, workspace, row.role)


async def installation_for(token, db, *, lock=False):
    if measurements.get() is not None:
        with phase("pool"):
            connection = await db.connection()
        measurements.get()["checkedout"] = connection.engine.pool.checkedout()
    with phase("auth"):
        hashed = token_hash(token, "fga_")
        statement = (select(d.agents.c.id, d.agents.c.workspace_id)
                              .join(d.credentials, d.credentials.c.agent_id == d.agents.c.id)
                              .where(d.credentials.c.token_hash == hashed, d.credentials.c.revoked_at.is_(None)))
        if lock:
            # Use the exact presented installation credential as the revocation barrier.
            statement = statement.with_for_update(of=d.credentials)
        result = await db.execute(statement)
    row = result.first()
    if not row:
        raise HTTPException(401, "invalid_credential")
    return Principal(row.id, row.workspace_id, "agent")


async def installation(token: Token, db: Db):
    return await installation_for(token, db)


async def ingestion_installation(token: Token, db: Db):
    return await installation_for(token, db, lock=True)


Dash = Annotated[Principal, Depends(dashboard)]
Agent = Annotated[Principal, Depends(installation)]
IngestionAgent = Annotated[Principal, Depends(ingestion_installation)]


def require(principal, *roles):
    if principal.role not in roles:
        raise HTTPException(403, "insufficient_role")


class RequestLimits:
    def __init__(self, app):
        self.app = app
        self.rate = defaultdict(int)
        self.bucket = int(monotonic() // 60)

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        interval = int(monotonic() // 60)
        if interval != self.bucket:
            self.rate.clear()
            self.bucket = interval
        ip = (scope.get("client") or ("unknown",))[0]
        if (ip not in self.rate and len(self.rate) >= 4096) or self.rate[ip] >= 600:
            response = JSONResponse({"detail": "rate_limited"}, 429, headers={"Retry-After": "60"})
            return await response(scope, receive, send)
        self.rate[ip] += 1
        if scope["method"] not in {"POST", "PATCH"}:
            return await self.app(scope, receive, send)
        body = bytearray()
        while True:
            message = await receive()
            if message["type"] == "http.disconnect":
                return
            chunk = message.get("body", b"")
            if len(chunk) + len(body) > 256 * 1024:
                return await JSONResponse({"detail": "body_too_large"}, 413)(scope, receive, send)
            body.extend(chunk)
            if not message.get("more_body"):
                break
        sent = False

        async def replay():
            nonlocal sent
            if sent:
                return await receive()
            sent = True
            return {"type": "http.request", "body": bytes(body), "more_body": False}

        return await self.app(scope, replay, send)


def create_app(*, profile_ingestion=False):
    load_dotenv()
    app = FastAPI(title="Flowgrid AgentGuard", version="0.1.0", lifespan=lifespan)
    app.state.profile_ingestion = profile_ingestion
    origins = [origin.strip() for origin in os.getenv("CORS_ORIGINS", "").split(",") if origin.strip()]
    if any(not re.fullmatch(r"https?://[A-Za-z0-9.:-]+", origin) for origin in origins):
        raise ValueError("CORS_ORIGINS must contain explicit origins")
    if origins:
        app.add_middleware(CORSMiddleware, allow_origins=origins, allow_credentials=False,
                           allow_methods=["GET", "POST", "PATCH", "DELETE"],
                           allow_headers=["Authorization", "Content-Type", "X-Workspace-Id", "Last-Event-ID"])
    app.add_middleware(RequestLimits)
    if profile_ingestion:
        app.add_middleware(IngestionProbe)

    @app.exception_handler(RequestValidationError)
    async def invalid(_request, _error):
        return JSONResponse({"detail": "invalid_request"}, 422)

    @app.exception_handler(SQLAlchemyError)
    async def db_error(_request, _error):
        return JSONResponse({"detail": "database_unavailable"}, 503)

    @app.get("/health/live")
    async def live():
        return {"status": "live"}

    @app.get("/health/ready")
    async def ready(db: Db):
        try:
            await db.execute(text("SELECT 1 FROM stream LIMIT 1"))
        except (SQLAlchemyError, OSError, TimeoutError):
            raise HTTPException(503, "database_unavailable") from None
        return {"status": "ready"}

    from .routes import router
    app.include_router(router, prefix="/api/v1")
    from .lab import router as lab_router
    app.include_router(lab_router, prefix="/api/v1")
    return app


def sse(cursor, kind, payload):
    return f"id: {cursor}\nevent: {kind}\ndata: {json.dumps(payload, separators=(',', ':'))}\n\n"


app = create_app()
