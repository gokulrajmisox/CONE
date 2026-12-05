"""Deliver already-redacted local events independently of the Codex hook process."""

import asyncio
import hashlib
import os
import random
import re
import sqlite3
import subprocess
import tempfile
from contextlib import contextmanager
from pathlib import Path
from urllib.parse import urlsplit

import httpx
from pydantic import ValidationError

from .schemas import Event


class Queue:
    def __init__(self, path):
        if not path.is_file():
            raise ValueError("Expected an existing AgentGuard SQLite file")
        self.path = path

    @contextmanager
    def connection(self):
        db = sqlite3.connect(self.path, timeout=2, autocommit=False)
        try:
            with db:
                yield db
        finally:
            db.close()

    def pending(self, size):
        with self.connection() as db:
            db.execute("CREATE TABLE IF NOT EXISTS delivery (id TEXT PRIMARY KEY, status TEXT NOT NULL)")
            db.execute("CREATE TABLE IF NOT EXISTS delivery_counters (key TEXT PRIMARY KEY, value INTEGER NOT NULL)")
            rows = db.execute("""
                SELECT events.id, payload FROM events LEFT JOIN delivery USING(id)
                WHERE status IS NULL
                ORDER BY CASE WHEN json_valid(payload)
                    THEN CASE WHEN json_extract(payload,'$.decision')='deny' THEN 0 ELSE 1 END
                    ELSE 1 END, events.rowid
                LIMIT ?
            """, (size,)).fetchall()
        valid = []
        for event_id, data in rows:
            try:
                event = Event.model_validate_json(data)
                if event.eventId != event_id:
                    raise ValueError("event_key_mismatch")
            except (ValidationError, ValueError):
                self.mark([event_id], "quarantined")
                continue
            valid.append(event.model_dump(mode="json"))
        return valid

    def mark(self, ids, status):
        with self.connection() as db:
            db.executemany("INSERT INTO delivery VALUES (?,?) ON CONFLICT(id) DO UPDATE SET status=excluded.status",
                           [(event_id, status) for event_id in ids])

    def stats(self):
        with self.connection() as db:
            backlog, quarantine = db.execute("""
                SELECT count(*) FILTER (WHERE status IS NULL), count(*) FILTER (WHERE status='quarantined')
                FROM events LEFT JOIN delivery USING(id)
            """).fetchone()
            dropped = db.execute("SELECT value FROM delivery_counters WHERE key='dropped'").fetchone()
        return {"backlog": backlog, "dropped": dropped[0] if dropped else 0, "degraded": quarantine > 0}


async def flush(client, queue, size):
    records = queue.pending(size)
    if not records:
        return 0
    response = await client.post("events/batch", json={"events": records})
    if response.status_code in (409, 422) and len(records) > 1:
        count = 0
        for record in records:
            response = await client.post("events/batch", json={"events": [record]})
            count += ack_response(queue, [record], response)
        return count
    return ack_response(queue, records, response)


def ack_response(queue, records, response):
    expected = {record["eventId"] for record in records}
    if response.status_code in {409, 422}:
        queue.mark(expected, "quarantined")
        return 0
    response.raise_for_status()
    data = response.json()
    acknowledged = data.get("acknowledged") if isinstance(data, dict) else None
    if (not isinstance(acknowledged, list) or not all(isinstance(item, str) for item in acknowledged)
            or set(acknowledged) != expected):
        raise ValueError("invalid_acknowledgment")
    queue.mark(expected, "acked")
    return len(expected)


def replace_policy(target, payload):
    with tempfile.NamedTemporaryFile(dir=target.parent, delete=False) as file:
        temporary = Path(file.name)
        file.write(payload)
        file.flush()
        os.fsync(file.fileno())
    try:
        os.replace(temporary, target)
    finally:
        temporary.unlink(missing_ok=True)


def apply_policy(policy, target, approved, engine):
    # Reuse the TypeScript validator before atomically replacing the active file.
    payload = policy["configurationText"].encode("utf-8")
    actual = hashlib.sha256(payload).hexdigest()
    if actual != policy["digest"] or actual != approved or target is None:
        return "rejected"
    result = subprocess.run(
        ["node", "--input-type=module", "-e",
         "import {readFileSync} from 'node:fs'; "
         "const {validatePolicy}=await import(process.argv[1]); validatePolicy(JSON.parse(readFileSync(0,'utf8')));",
         engine.resolve().as_uri()], input=payload, capture_output=True, check=False, timeout=10,
    )
    if result.returncode:
        return "rejected"
    if not target.is_absolute() or target.is_symlink():
        raise ValueError("invalid_policy_destination")
    if not target.exists() or target.read_bytes() != payload:
        replace_policy(target, payload)
    return "applied"


async def sync_policy(client, target, approved, engine):
    response = await client.get("agents/policy")
    response.raise_for_status()
    policy = response.json()
    if policy is None:
        return None
    approved_target = target is not None and approved == policy["digest"]
    if approved_target and (not target.is_absolute() or target.is_symlink()):
        raise ValueError("invalid_policy_destination")
    previous = target.read_bytes() if approved_target and target.is_file() else None
    status = await asyncio.to_thread(apply_policy, policy, target, approved, engine)
    try:
        response = await client.post("agents/policy/ack", json={
            key: policy[key] for key in ("policyId", "version", "digest")
        } | {"status": status})
        response.raise_for_status()
    except httpx.HTTPError:
        if status == "applied" and target is not None and target.is_file() and not target.is_symlink():
            current = target.read_bytes()
            if current != previous and hashlib.sha256(current).hexdigest() == approved:
                if previous is None:
                    target.unlink()
                else:
                    replace_policy(target, previous)
        raise
    return status


async def main():
    credential = os.getenv("FLOWGRID_AGENT_TOKEN", "").strip()
    if not re.fullmatch(r"fga_[A-Za-z0-9_-]{43}", credential):
        raise SystemExit("Expected the complete installation credential starting with fga_. No data was sent.")
    expected = os.getenv("FLOWGRID_LAB_AGENT_ID")
    root = Path(os.environ["FLOWGRID_STATE_DIR"])
    base = os.environ["FLOWGRID_API_URL"].rstrip("/") + "/api/v1/"
    parsed = urlsplit(base)
    local = parsed.scheme == "http" and parsed.hostname in {"127.0.0.1", "localhost", "::1"}
    if (parsed.scheme != "https" and not local) or parsed.username or parsed.password or parsed.query or parsed.fragment:
        raise ValueError("Expected authenticated HTTPS or a loopback test endpoint")
    if not root.is_absolute():
        raise ValueError("FLOWGRID_STATE_DIR must be absolute")
    outbox = root / "agentguard.sqlite"
    target = os.getenv("FLOWGRID_POLICY_PATH")
    engine = Path(__file__).resolve().parents[2] / "plugin/hooks/policy.ts"
    size = min(100, max(1, int(os.getenv("FLOWGRID_UPLOAD_BATCH", "50"))))
    interval = min(60.0, max(0.25, float(os.getenv("FLOWGRID_UPLOAD_INTERVAL", "2"))))
    failures = 0
    next_heartbeat = 0.0
    async with httpx.AsyncClient(base_url=base, headers={
        "Authorization": "Bearer " + credential,
    }, timeout=10, trust_env=False) as client:
        while True:
            try:
                queue = Queue(outbox) if outbox.is_file() else None
                clock = asyncio.get_running_loop().time()
                heartbeat_due = clock >= next_heartbeat
                if heartbeat_due:
                    heartbeat = queue.stats() if queue else {}
                    if expected:
                        heartbeat["expectedAgentId"] = expected
                    response = await client.post("agents/heartbeat", json=heartbeat)
                    response.raise_for_status()
                    next_heartbeat = clock + response.json()["heartbeatSeconds"]
                if queue:
                    await flush(client, queue, size)
                if heartbeat_due:
                    await sync_policy(client, Path(target) if target else None,
                                      os.getenv("FLOWGRID_APPROVED_POLICY_SHA256"), engine)
                failures = 0
                await asyncio.sleep(interval)
            except (httpx.HTTPError, ValueError, OSError, sqlite3.Error, subprocess.TimeoutExpired) as error:
                failures += 1
                code = error.response.status_code if isinstance(error, httpx.HTTPStatusError) else None
                if code in {401, 403}:
                    raise SystemExit("Uploader stopped. Credential rejected or assigned to a different installation. "
                                     "Use the matching installation credential. Backlog retained.") from None
                delay = 60 if code == 429 else min(60, interval * 2 ** min(failures, 8))
                reason = {
                    429: "service rate limited the uploader",
                }.get(code, f"HTTP {code}" if code is not None else type(error).__name__)
                print(f"uploader retry: {reason}; backlog retained", flush=True)
                await asyncio.sleep(delay + random.random())


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        print("Uploader stopped. Backlog retained.")
