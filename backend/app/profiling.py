from contextlib import contextmanager
from contextvars import ContextVar
from time import perf_counter

from sqlalchemy import event

measurements = ContextVar("ingestion_measurements", default=None)


@contextmanager
def phase(name):
    sample = measurements.get()
    if sample is None:
        yield
        return
    start = perf_counter()
    try:
        yield
    finally:
        sample[name] = sample.get(name, 0) + (perf_counter() - start) * 1000


def attach(engine):
    @event.listens_for(engine.sync_engine, "before_cursor_execute")
    def before(_conn, _cursor, _sql, _params, context, _many):
        if measurements.get() is not None:
            context.flowgrid_start = perf_counter()

    @event.listens_for(engine.sync_engine, "after_cursor_execute")
    def after(_conn, _cursor, _sql, _params, context, _many):
        sample = measurements.get()
        if sample is not None:
            sample["sql"] = sample.get("sql", 0) + (perf_counter() - context.flowgrid_start) * 1000
            sample["queries"] = sample.get("queries", 0) + 1


class IngestionProbe:
    """Benchmark-only ASGI middleware. Records aggregate timings, never request data."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or scope["path"] != "/api/v1/events/batch":
            return await self.app(scope, receive, send)
        sample = {}
        token = measurements.set(sample)
        start = perf_counter()

        async def timed_send(message):
            if message["type"] == "http.response.start":
                if "ready" in sample:
                    sample["serialize"] = (perf_counter() - sample.pop("ready")) * 1000
                sample["server"] = (perf_counter() - start) * 1000
                timings = ", ".join(f"{key};dur={value:.4f}" for key, value in sample.items())
                message = {**message, "headers": [*message["headers"], (b"server-timing", timings.encode())]}
            await send(message)

        try:
            return await self.app(scope, receive, timed_send)
        finally:
            measurements.reset(token)


def response_ready():
    sample = measurements.get()
    if sample is not None:
        sample["ready"] = perf_counter()
