import asyncio
import math
import hashlib
import json
import os
import secrets
import socket
import sqlite3
import subprocess
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from pathlib import Path

import httpx
import pytest
import uvicorn
from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy import select

from app import database as d
from app import services
from app.main import RequestLimits, create_app, integer
from app.schemas import Event, Policy
from app.services import connection, digest, uid
from app.uploader import Queue, apply_policy, flush

REPO = Path(__file__).resolve().parents[2]
POLICY = json.loads((REPO / "plugin/policy/default.json").read_text(encoding="utf-8"))


def id_for(label):
    return hashlib.sha256(label.encode()).hexdigest()


def event(label="first", kind="SessionStart", **data):
    return dict(schemaVersion=1, eventId=id_for(label), eventType=kind,
                timestamp=datetime.now(UTC).isoformat(), sessionId=id_for("session"),
                executionStatus="observed") | data


def pre(label="blocked", **data):
    return event(label, "PreToolUse", toolCallId=id_for(label + "tool"), toolName="apply_patch",
                 actionCategory="patch", decision="deny", executionStatus="blocked", severity="high",
                 reasonCode="protected", incidentId=id_for(label + "incident"),
                 policyId="FG-P003", policyVersion="1.0.0") | data


def test_health_openapi_and_auth(monkeypatch):
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.setattr("app.main.load_dotenv", lambda: None)
    with TestClient(create_app()) as client:
        assert client.get("/health/live").status_code == 200
        assert client.get("/health/ready").status_code == 503
        assert "/api/v1/events/stream" in client.get("/openapi.json").json()["paths"]
        assert client.post("/api/v1/events/batch", content=b"x" * (256 * 1024 + 1)).status_code == 413


def test_rate_limit(monkeypatch):
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.setattr("app.main.load_dotenv", lambda: None)
    monkeypatch.setattr("app.main.monotonic", lambda: 0)
    limiter = RequestLimits(create_app())
    limiter.rate["testclient"] = 599
    with TestClient(limiter) as client:
        assert client.get("/health/live").status_code == 200
        assert client.get("/health/live").status_code == 429


def test_compatibility_and_strict_input(monkeypatch):
    monkeypatch.setenv("DB_POOL_SIZE", "0")
    with pytest.raises(ValueError):
        integer("DB_POOL_SIZE", 5, 1, 50)
    with pytest.raises(ValueError):
        d.engine_for("postgresql://user:placeholder@example.test/database?sslmode=disable")
    with pytest.raises(ValueError):
        d.engine_for("postgresql://user:placeholder@localhost/database?sslmode=disable&sslrootcert=/tmp/ca.crt")
    with pytest.raises(ValueError):
        d.engine_for(
            "postgresql://postgres.ref:placeholder@aws-0-ap-northeast-1.pooler.supabase.com:6543/postgres?sslmode=require",
            migration=True,
        )
    with pytest.raises(ValidationError):
        Event.model_validate(event(rawPrompt="synthetic-secret"))
    with pytest.raises(ValidationError):
        Event.model_validate(event(timestamp="2026-12-03"))
    with pytest.raises(ValidationError):
        Policy.model_validate(POLICY | {"rules": POLICY["rules"] * 2})


def test_supabase_tls_and_pooler_modes():
    import ssl
    from sqlalchemy.pool import NullPool

    assert d.ssl_context("disable") is False
    req_ctx = d.ssl_context("require")
    assert isinstance(req_ctx, ssl.SSLContext)
    assert req_ctx.verify_mode == ssl.CERT_NONE and not req_ctx.check_hostname
    full_ctx = d.ssl_context("verify-full")
    assert full_ctx.verify_mode == ssl.CERT_REQUIRED and full_ctx.check_hostname

    tx_engine = d.engine_for(
        "postgresql://postgres.ref:placeholder@aws-0-ap-northeast-1.pooler.supabase.com:6543/postgres?sslmode=require"
    )
    assert isinstance(tx_engine.pool, NullPool)

    sess_engine = d.engine_for(
        "postgresql://postgres.ref:placeholder@aws-0-ap-northeast-1.pooler.supabase.com:5432/postgres?sslmode=require",
        migration=True,
    )
    assert isinstance(sess_engine.pool, NullPool)

    runtime_session_engine = d.engine_for(
        "postgresql://postgres.ref:placeholder@aws-0-ap-northeast-1.pooler.supabase.com:5432/postgres?sslmode=require",
        pool=3,
        overflow=1,
    )
    assert runtime_session_engine.pool.size() == 3


def test_connection_statuses():
    clock = datetime.now(UTC)
    for seconds, degraded, status in ((20, False, "connected"), (20, True, "degraded"),
                                      (80, False, "stale"), (150, False, "disconnected")):
        assert connection({"heartbeat": clock - timedelta(seconds=seconds), "degraded": degraded}, 20, clock) == status
    assert connection({"heartbeat": None}, 20, clock) == "unknown"


def local_queue(path, *events):
    with sqlite3.connect(path) as db:
        db.execute("CREATE TABLE events(id TEXT PRIMARY KEY,payload TEXT)")
        db.executemany("INSERT INTO events VALUES (?, ?)", [(e["eventId"], json.dumps(e)) for e in events])
    return Queue(path)


def test_queue_recovery_and_privacy(tmp_path):
    valid = pre()
    private = event("private", rawOutput="synthetic-secret")
    path = tmp_path / "queue.sqlite"
    queue = local_queue(path, private, valid)
    assert [e["eventId"] for e in queue.pending(2)] == [valid["eventId"]]
    assert queue.stats() == {"backlog": 1, "dropped": 0, "degraded": True}

    async def simulate():
        def offline(_):
            raise httpx.ConnectError("synthetic outage")

        async with httpx.AsyncClient(base_url="http://localhost/", transport=httpx.MockTransport(offline)) as client:
            with pytest.raises(httpx.ConnectError):
                await flush(client, queue, 10)
        recovered = Queue(path)
        assert recovered.stats()["backlog"] == 1
        async with httpx.AsyncClient(base_url="http://localhost/", transport=httpx.MockTransport(
            lambda _: httpx.Response(200, json={"acknowledged": [valid["eventId"]]}),
        )) as client:
            assert await flush(client, recovered, 10) == 1
        assert Queue(path).stats()["backlog"] == 0

    asyncio.run(simulate())


def test_policy_activation_requires_explicit_digest_and_typescript_validation(tmp_path):
    text = json.dumps(POLICY)
    hashed = digest(text)
    destination = tmp_path / "policy.json"
    destination.write_text("original")
    config = {"configurationText": text, "digest": hashed}
    engine = REPO / "plugin/hooks/policy.ts"
    assert apply_policy(config, destination, None, engine) == "rejected"
    assert destination.read_text() == "original"
    assert apply_policy(config, destination, hashed, engine) == "applied"
    assert destination.read_text() == text


@pytest.fixture
def server():
    if os.getenv("FLOWGRID_TEST_DATABASE") != "1" or not os.getenv("DATABASE_URL"):
        pytest.skip("requires an explicitly authorized disposable PostgreSQL database")
    dsn = os.environ["DATABASE_URL"]

    async def seed():
        engine = d.engine_for(dsn)
        accounts = []
        try:
            async with engine.begin() as conn:
                for _ in range(2):
                    org, workspace, user = uid(), uid(), uid()
                    token = "fgd_" + secrets.token_urlsafe(32)
                    await conn.execute(d.organizations.insert().values(id=org, name="Synthetic"))
                    await conn.execute(d.workspaces.insert().values(id=workspace, organization_id=org, name="Synthetic"))
                    await conn.execute(d.users.insert().values(id=user, token_hash=digest(token)))
                    await conn.execute(d.memberships.insert().values(user_id=user, workspace_id=workspace, role="admin"))
                    accounts.append({"Authorization": "Bearer " + token, "X-Workspace-Id": workspace})
                assert await conn.scalar(select(d.workspaces.c.id).limit(1))
        finally:
            await engine.dispose()
        return accounts

    accounts = asyncio.run(seed())
    listening = socket.socket()
    listening.bind(("127.0.0.1", 0))
    port = listening.getsockname()[1]
    runner = uvicorn.Server(uvicorn.Config(
        create_app(profile_ingestion=os.getenv("FLOWGRID_PERFORMANCE") == "1"),
        log_level="warning", access_log=False,
    ))
    thread = threading.Thread(target=runner.run, kwargs={"sockets": [listening]}, daemon=True)
    startup = time.perf_counter()
    thread.start()
    try:
        with httpx.Client(base_url=f"http://127.0.0.1:{port}/api/v1/", timeout=10, trust_env=False) as client:
            for _ in range(100):
                if runner.started:
                    break
                time.sleep(0.05)
            assert runner.started
            if os.getenv("FLOWGRID_PERFORMANCE") == "1":
                print(f"Uvicorn startup to ready, including pool warmup: {time.perf_counter() - startup:.3f} s")
            yield client, accounts
    finally:
        runner.should_exit = True
        thread.join(10)
        listening.close()


def enroll(client, dashboard):
    response = client.post("agents/register", headers=dashboard, json={
        "harness": "codex", "harnessVersion": "0.172.0", "pluginVersion": "0.2.0",
    })
    assert response.status_code == 201, response.text
    return response.json()["agentId"], {"Authorization": "Bearer " + response.json()["credential"]}


@pytest.mark.postgres
def test_postgres_ingestion_sse_and_roles(server):
    client, (dashboard, other) = server
    agent_id, agent = enroll(client, dashboard)
    assert client.post("agents/heartbeat", headers=agent, json={}).status_code == 200
    assert client.get(f"agents/{agent_id}", headers=other).status_code == 404
    assert client.get(f"agents/{agent_id}", headers=dashboard).json()["protectionState"] == "unknown"
    assert client.get("events/stream", headers=agent).status_code == 401
    blocked = pre()
    allowed = pre("allowed", decision="allow", executionStatus="allowed", severity=None, incidentId=None,
                  reasonCode="allowed")
    post = event("done", "PostToolUse", executionStatus="executed", toolCallId=allowed["toolCallId"],
                 toolName="apply_patch", durationMs=25)
    with client.stream("GET", "events/stream", headers=dashboard) as response:
        assert response.status_code == 200
        stream = response.iter_lines()
        cursor = int(next(stream).removeprefix("id: "))
        result = client.post("events/batch", headers=agent, json={"events": [post, allowed, blocked]})
        assert result.status_code == 200, result.text
        assert result.json()["inserted"] == 3
        for line in stream:
            if line == "event: incident.created":
                break
        else:
            pytest.fail("Missing committed incident SSE event")
    with client.stream("GET", "events/stream", headers=dashboard | {"Last-Event-ID": str(cursor)}) as response:
        assert response.status_code == 200
        assert any(line == "event: tool.executed" for line in response.iter_lines())
    assert client.get("events", headers=other).json()["items"] == []
    with client.stream("GET", "events/stream", headers=other) as response:
        assert next(response.iter_lines()) == "id: 0"
    assert client.post("events/batch", headers=agent, json={"events": [post, allowed, blocked]}).json()["inserted"] == 0
    conflict = client.post("events/batch", headers=agent, json={"events": [
        event("rollback"), blocked | {"timestamp": datetime.now(UTC).isoformat()},
    ]})
    assert conflict.status_code == 409
    assert len(client.get("events", headers=dashboard).json()["items"]) == 3
    analytics = client.get("analytics/overview", headers=dashboard).json()
    assert analytics["allowedDecisions"] == analytics["blockedDecisions"] == analytics["successfulExecutions"] == 1
    assert analytics["meanExecutionDurationMs"] == 25
    info = client.get(f"incidents/{blocked['incidentId']}", headers=dashboard, params={"agent_id": agent_id}).json()
    assert info["status"] == "open"
    path = f"incidents/{blocked['incidentId']}/steps"
    step = {"agentId": agent_id, "stage": "test", "eventId": blocked["eventId"], "outcome": "pass"}
    assert client.post(path, headers=dashboard, json=step).status_code == 409
    assert client.post(path, headers=dashboard, json=step | {"stage": "understand"}).json()["stage"] == 1
    assert client.delete(f"agents/{agent_id}/credential", headers=dashboard).status_code == 204
    assert client.post("agents/heartbeat", headers=agent, json={}).status_code == 401


@pytest.mark.postgres
def test_evidence_backed_resolution_to_completion(server):
    client, (dashboard, _) = server
    agent_id, agent = enroll(client, dashboard)
    denial = pre("resolution")
    observed = [event(f"evidence-{number}") for number in range(3)]
    post_events = [event(f"execution-{number}", "PostToolUse", executionStatus=state,
                         toolCallId=id_for(f"execution-tool-{number}"), toolName="apply_patch")
                   for number, state in enumerate(("executed", "failed", "executed"))]
    response = client.post("events/batch", headers=agent, json={"events": [denial, *observed, *post_events]})
    assert response.status_code == 200, response.text
    route = f"incidents/{denial['incidentId']}/steps"
    for stage, proof in zip(("understand", "locate", "verify", "find-solution", "implement"),
                            [denial, *observed, post_events[0]], strict=True):
        response = client.post(route, headers=dashboard, json={
            "agentId": agent_id, "stage": stage, "outcome": "pass", "eventId": proof["eventId"],
        })
        assert response.status_code == 200, response.text
    test = {"agentId": agent_id, "stage": "test", "outcome": "pass", "eventId": post_events[1]["eventId"]}
    assert client.post(route, headers=dashboard, json=test).status_code == 409
    assert client.post(route, headers=dashboard, json=test | {"outcome": "fail"}).json()["status"] == "open"
    assert client.post(route, headers=dashboard, json=test | {
        "eventId": post_events[2]["eventId"],
    }).json()["status"] == "resolved"


@pytest.mark.postgres
def test_postgres_policy_delivery_and_sync(server):
    client, (dashboard, other) = server
    agent_id, agent = enroll(client, dashboard)
    request = {"name": "Synthetic policy", "active": True, "target": agent_id, "configuration": POLICY}
    assert client.post("policies", headers=other, json=request).status_code == 404
    creation = client.post("policies", headers=dashboard, json=request)
    assert creation.status_code == 201, creation.text
    delivered = client.get("agents/policy", headers=agent).json()
    assert digest(delivered["configurationText"]) == delivered["digest"]
    ack = {key: delivered[key] for key in ("policyId", "version", "digest")} | {"status": "applied"}
    assert client.post("agents/policy/ack", headers=agent, json=ack).status_code == 200
    assert client.post("agents/policy/ack", headers=agent, json=ack | {"digest": id_for("wrong")}).status_code == 409
    assert client.patch(f"policies/{delivered['policyId']}", headers=dashboard,
                        json={"configuration": POLICY}).status_code == 409


@pytest.mark.postgres
def test_concurrent_postgres_batch_retry(server):
    client, (dashboard, _) = server
    _, agent = enroll(client, dashboard)
    body = {"events": [pre("concurrent")]}
    with ThreadPoolExecutor(max_workers=8) as pool:
        results = list(pool.map(lambda _: client.post("events/batch", headers=agent, json=body), range(8)))
    assert all(response.status_code == 200 for response in results)
    assert sum(response.json()["inserted"] for response in results) == 1
    assert len(client.get("incidents", headers=dashboard).json()) == 1


@pytest.mark.postgres
def test_publication_cursor_follows_commit_order(server, monkeypatch):
    client, (dashboard, _) = server
    first_id, first = enroll(client, dashboard)
    _, second = enroll(client, dashboard)
    entered, release = threading.Event(), threading.Event()
    original = services.publish

    async def delayed_publish(db, workspace, items, **kwargs):
        if kwargs.get("agent") == first_id:
            entered.set()
            if not await asyncio.to_thread(release.wait, 10):
                raise RuntimeError("Publication test gate timed out")
        return await original(db, workspace, items, **kwargs)

    monkeypatch.setattr(services, "publish", delayed_publish)
    earlier_insert, earlier_commit = event("first-insert"), event("first-commit")
    with ThreadPoolExecutor(max_workers=1) as pool:
        pending = pool.submit(client.post, "events/batch", headers=first, json={"events": [earlier_insert]})
        try:
            assert entered.wait(5)
            assert client.post("events/batch", headers=second, json={
                "events": [earlier_commit],
            }).json()["inserted"] == 1
            initial = client.get("events", headers=dashboard).json()
            assert [item["id"] for item in initial["items"]] == [earlier_commit["eventId"]]
        finally:
            release.set()
        assert pending.result(timeout=10).json()["inserted"] == 1
    next_page = client.get("events", headers=dashboard, params={"after": initial["nextCursor"]}).json()
    assert [item["id"] for item in next_page["items"]] == [earlier_insert["eventId"]]
    with client.stream("GET", "events/stream", headers=dashboard | {"Last-Event-ID": "0"}) as response:
        stream_lines = response.iter_lines()
        events = []
        for line in stream_lines:
            if line.startswith("data: ") and (data := json.loads(line[6:])).get("eventId"):
                events.append(data["eventId"])
            if len(events) == 2:
                break
    assert events == [earlier_commit["eventId"], earlier_insert["eventId"]]


@pytest.mark.postgres
def test_live_codex_outbox_to_postgres_and_sse(server, tmp_path):
    evidence = os.getenv("FLOWGRID_NATIVE_RUN")
    if not evidence:
        pytest.skip("provide a fresh authenticated native canary run")
    path = Path(evidence)
    cases = {item["case"]: item for item in json.loads((path / "summary.json").read_text())}
    assert cases["allow"]["before"] != cases["allow"]["after"]
    assert cases["deny"]["before"] == cases["deny"]["after"]
    assert cases["sandbox-control"]["before"] != cases["sandbox-control"]["after"]
    queues = []
    for case in ("allow", "deny"):
        destination = tmp_path / f"{case}.sqlite"
        with sqlite3.connect(path / f"{case}-state/agentguard.sqlite") as source, sqlite3.connect(destination) as target:
            source.backup(target)
        queues.append(Queue(destination))
    client, (dashboard, _) = server
    _, agent = enroll(client, dashboard)

    async def deliver():
        offline_socket = socket.socket()
        offline_socket.bind(("127.0.0.1", 0))
        offline_port = offline_socket.getsockname()[1]
        try:
            async with httpx.AsyncClient(base_url=f"http://127.0.0.1:{offline_port}", timeout=1,
                                         trust_env=False) as offline:
                for queue in queues:
                    pending = queue.pending(100)
                    with pytest.raises((httpx.ConnectError, httpx.ConnectTimeout)):
                        await flush(offline, queue, 100)
                    assert queue.stats()["backlog"] == len(pending)
        finally:
            offline_socket.close()
        async with httpx.AsyncClient(base_url=str(client.base_url), headers=agent, trust_env=False) as uploader:
            delivered = 0
            for queue in queues:
                restarted = Queue(queue.path)
                delivered += await flush(uploader, restarted, 100)
                assert await flush(uploader, restarted, 100) == 0
            return delivered

    with client.stream("GET", "events/stream", headers=dashboard) as response:
        messages = response.iter_lines()
        assert next(messages) == "id: 0"
        total = asyncio.run(deliver())
        assert any(line == "event: incident.created" for line in messages)
    assert len(client.get("events", headers=dashboard).json()["items"]) == total
    assert len(client.get("incidents", headers=dashboard).json()) == 1
    overview = client.get("analytics/overview", headers=dashboard).json()
    assert overview["blockedDecisions"] == overview["successfulExecutions"] == 1
    assert overview["inputTokens"] > 0
    print(f"Native outbox delivered {total} committed rows, one incident, and one observed execution")


@pytest.mark.postgres
def test_fifty_agent_workload(server):
    if os.getenv("FLOWGRID_PERFORMANCE") != "1":
        pytest.skip("opt-in 50-agent performance workload")
    client, (dashboard, _) = server
    credentials = [enroll(client, dashboard)[1] for _ in range(50)]

    def send(index):
        started = time.perf_counter()
        response = client.post("events/batch", headers=credentials[index], json={"events": [
            event(f"load-{index}-{number}") for number in range(5)
        ]})
        elapsed = (time.perf_counter() - started) * 1000
        timing = dict((key, float(value)) for key, value in (
            field.split(";dur=") for field in response.headers.get("server-timing", "").split(", ") if field
        ))
        return elapsed, response.status_code, response.json().get("inserted"), timing

    with client.stream("GET", "events/stream", headers=dashboard) as response:
        stream = response.iter_lines()
        assert next(stream) == "id: 0"
        cpu = time.process_time()
        start = time.perf_counter()
        with ThreadPoolExecutor(max_workers=10) as pool:
            results = list(pool.map(send, range(50)))
        total_time = time.perf_counter() - start
        errors = sum(status != 200 or inserted != 5 for _, status, inserted, _ in results)
        print(f"ingestion errors {errors}/50; process CPU {time.process_time() - cpu:.3f}s")
        assert errors == 0
        deliveries = []
        for line in stream:
            if line == "event: session.started":
                deliveries.append(time.perf_counter() - start)
                if len(deliveries) == 250:
                    break
        assert len(deliveries) == 250
    print(f"50 agents / 250 events / batch 5 / concurrency 10 / {250 / total_time:.1f} events/s / "
          f"{50 / total_time:.1f} requests/s / full burst and SSE drain {deliveries[-1]:.3f} s")

    def percentiles(values):
        ordered = sorted(values)
        return "/".join(f"{ordered[math.ceil(len(ordered) * percentile) - 1]:.3f}"
                        for percentile in (0.50, 0.95, 0.99))

    print(f"ingestion p50/p95/p99 ms: {percentiles([row[0] for row in results])}")
    samples = [row[3] for row in results]
    for key in sorted(set().union(*samples)):
        print(f"{key} p50/p95/p99: {percentiles([sample.get(key, 0) for sample in samples])}")
    if os.name == "nt":
        rss = subprocess.check_output(["powershell", "-NoProfile", "-Command",
                                       f"(Get-Process -Id {os.getpid()}).WorkingSet64"], text=True)
        print(f"Python process working set after burst: {int(rss) / 1024**2:.1f} MiB")
    cursor = 0
    seen = set()
    for _ in range(3):
        page = client.get("events", headers=dashboard, params={"limit": 100, "after": cursor}).json()
        for item in page["items"]:
            assert item["sequence"] > cursor
            cursor = item["sequence"]
            seen.add(item["id"])
        assert page["nextCursor"] == cursor
    assert len(seen) == 250

    samples = []
    with client.stream("GET", "events/stream", headers=dashboard) as response:
        lines = response.iter_lines()
        assert next(lines) == "id: 250"
        for number in range(20):
            response = client.post("events/batch", headers=credentials[0], json={
                "events": [event(f"latency-{number}")],
            })
            acknowledged = time.perf_counter()
            assert response.json()["inserted"] == 1
            assert any(line == "event: session.started" for line in lines)
            samples.append((time.perf_counter() - acknowledged) * 1000)
    print(f"SSE HTTP-ack-to-receive p95 {sorted(samples)[18]:.1f} ms across 20 serial samples")

    incident_samples, retry_samples = [], []
    for number in range(20):
        blocked = pre(f"profile-incident-{number}")
        for expected, stage, samples in ((1, "incidents", incident_samples), (0, "dedup", retry_samples)):
            response = client.post("events/batch", headers=credentials[0], json={"events": [blocked]})
            assert response.json()["inserted"] == expected
            for field in response.headers["server-timing"].split(", "):
                key, value = field.split(";dur=")
                if key == stage:
                    samples.append(float(value))
    print(f"separate incident creation p50/p95/p99 ms: {percentiles(incident_samples)}")
    print(f"separate persisted retry dedup p50/p95/p99 ms: {percentiles(retry_samples)}; duplicates 0")
