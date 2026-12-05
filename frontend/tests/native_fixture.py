"""Provision an isolated dashboard fixture and replay only native canary outboxes."""
import asyncio
import json
import os
import secrets
import sqlite3
import sys
import tempfile
from pathlib import Path

import httpx
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))

from app import database as d
from app.services import digest, uid
from app.uploader import Queue, flush, sync_policy


async def seed():
    engine = d.engine_for(os.environ["DATABASE_URL"])
    try:
        async with async_sessionmaker(engine)() as db, db.begin():
            organization, workspace, user, viewer = uid(), uid(), uid(), uid()
            other = uid()
            token = "fgd_" + secrets.token_urlsafe(32)
            viewer_token = "fgd_" + secrets.token_urlsafe(32)
            await db.execute(d.organizations.insert().values(id=organization, name="Synthetic browser fixture"))
            await db.execute(d.workspaces.insert().values(id=workspace, organization_id=organization, name="Canary workspace"))
            await db.execute(d.workspaces.insert().values(id=other, organization_id=organization, name="Other workspace"))
            await db.execute(d.users.insert(), [{"id": user, "token_hash": digest(token)},
                                                 {"id": viewer, "token_hash": digest(viewer_token)}])
            await db.execute(d.memberships.insert(), [{"user_id": user, "workspace_id": workspace, "role": "admin"},
                                                       {"user_id": user, "workspace_id": other, "role": "admin"},
                                                       {"user_id": viewer, "workspace_id": workspace, "role": "viewer"}])
        print(json.dumps({"workspace": workspace, "other": other, "token": token, "viewer": viewer_token}))
    finally:
        await engine.dispose()


async def verify_installation(workspace, agent):
    engine = d.engine_for(os.environ["DATABASE_URL"])
    try:
        async with engine.connect() as db:
            actual = (await db.execute(select(d.agents.c.id).where(d.agents.c.workspace_id == workspace))).scalars().all()
            assert actual == [agent], "Expected exactly one registered installation in the fixture workspace"
    finally:
        await engine.dispose()


async def deliver(case):
    run = Path(os.environ["FLOWGRID_NATIVE_RUN"])
    source = run / (case + "-state") / "agentguard.sqlite"
    if not source.is_file():
        raise ValueError("Native outbox missing")
    if case == "deny":
        evidence = next(item for item in json.loads((run / "summary.json").read_text()) if item["case"] == case)
        if evidence["before"] != evidence["after"]:
            raise ValueError("Protected canary hash changed")
    with tempfile.TemporaryDirectory(dir=ROOT / "backend/.cache") as scratch:
        copied = Path(scratch) / source.name
        src = sqlite3.connect(source.as_uri() + "?mode=ro", uri=True)
        dst = sqlite3.connect(copied)
        try:
            src.backup(dst)
        finally:
            src.close()
            dst.close()
        queue = Queue(copied)
        async with httpx.AsyncClient(base_url="http://127.0.0.1:8000/api/v1/", timeout=10,
                                     headers={"Authorization": "Bearer " + os.environ["FLOWGRID_TEST_AGENT_TOKEN"]}) as client:
            assert await flush(client, queue, 100) > 0
            assert await flush(client, queue, 100) == 0


async def apply_fixture_policy():
    async with httpx.AsyncClient(base_url="http://127.0.0.1:8000/api/v1/", timeout=10,
                                 headers={"Authorization": "Bearer " + os.environ["FLOWGRID_TEST_AGENT_TOKEN"]}) as client:
        with tempfile.TemporaryDirectory(dir=ROOT / "backend/.cache") as scratch:
            target = Path(scratch) / "active.json"
            status = await sync_policy(client, target, os.environ["FLOWGRID_TEST_POLICY_DIGEST"],
                                       ROOT / "plugin/hooks/policy.ts")
            assert status == "applied" and target.is_file()


async def upload_lab_outbox():
    directory = Path(os.environ["FLOWGRID_STATE_DIR"]).resolve(strict=True)
    if directory.parent.parent != ROOT / "tests/.day1-live/lab" or directory.name != "state":
        raise ValueError("Expected an Agent Lab fixture outbox")
    queue = Queue(directory / "agentguard.sqlite")
    async with httpx.AsyncClient(base_url="http://127.0.0.1:8000/api/v1/", timeout=10,
                                 headers={"Authorization": "Bearer " + os.environ["FLOWGRID_TEST_AGENT_TOKEN"]}) as client:
        assert await flush(client, queue, 100) > 0


if __name__ == "__main__":
    if os.getenv("FLOWGRID_TEST_DATABASE") != "1":
        raise SystemExit("Explicit disposable database authorization required")
    if sys.argv[1] == "seed":
        asyncio.run(seed())
    elif sys.argv[1] in {"allow", "deny"}:
        asyncio.run(deliver(sys.argv[1]))
    elif sys.argv[1] == "apply-policy":
        asyncio.run(apply_fixture_policy())
    elif sys.argv[1] == "lab":
        asyncio.run(upload_lab_outbox())
    elif sys.argv[1] == "verify-installation":
        asyncio.run(verify_installation(*sys.argv[2:]))
