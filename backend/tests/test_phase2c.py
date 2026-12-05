"""Integration of authorized policy sync and incident evidence from native canaries."""
import asyncio
import copy
import hashlib
import json
import os
import subprocess
import sys
from pathlib import Path
from uuid import uuid4

import httpx
import pytest

from app.uploader import sync_policy
from test_backend import POLICY, REPO, enroll, server as server


def test_stale_assignment_restores_previous_valid_policy(tmp_path):
    original = json.dumps(POLICY).encode()
    target = tmp_path / "active.json"
    target.write_bytes(original)
    chosen = json.dumps(POLICY | {"version": "stale-update"})
    digest = hashlib.sha256(chosen.encode()).hexdigest()

    def api(request):
        if request.method == "GET":
            return httpx.Response(200, json={"configurationText": chosen, "digest": digest,
                                             "policyId": "p", "version": "stale-update"})
        assert target.read_text() == chosen
        return httpx.Response(409)

    async def run():
        async with httpx.AsyncClient(base_url="http://localhost/", transport=httpx.MockTransport(api)) as client:
            with pytest.raises(httpx.HTTPStatusError):
                await sync_policy(client, target, digest, REPO / "plugin/hooks/policy.ts")

    asyncio.run(run())
    assert target.read_bytes() == original


def native_root():
    if os.getenv("FLOWGRID_PHASE2C_NATIVE") != "1":
        pytest.skip("requires the authorized native Codex fixture")
    return REPO / "tests/.day1-live" / ("phase2c-verify-" + uuid4().hex)


@pytest.mark.postgres
def test_native_synchronized_policy_and_budget(server):
    root = native_root()
    root.mkdir()
    target = root / "approved.json"
    client, (dashboard, other) = server
    agent_id, headers = enroll(client, dashboard)
    policy = copy.deepcopy(POLICY)
    policy["version"] = "phase2c-budget"
    for rule in policy["rules"]:
        if rule["kind"] == "budget":
            rule["threshold"] = 2
    invalid = copy.deepcopy(policy)
    next(rule for rule in invalid["rules"] if rule["kind"] == "budget")["threshold"] = 0
    request = {"name": "Integration budget", "active": True, "target": agent_id, "configuration": policy}
    assert client.post("policies", headers=dashboard, json=request | {"configuration": invalid}).status_code == 422
    assert client.post("policies", headers=other | {"X-Workspace-Id": dashboard["X-Workspace-Id"]},
                       json=request).status_code == 403
    created = client.post("policies", headers=dashboard, json=request)
    assert created.status_code == 201
    selected = client.get("agents/policy", headers=headers).json()
    invalid_ack = {"policyId": selected["policyId"], "version": "stale-version",
                   "digest": selected["digest"], "status": "applied"}
    assert client.post("agents/policy/ack", headers=headers, json=invalid_ack).status_code == 409
    engine = REPO / "plugin/hooks/policy.ts"

    async def synchronize():
        async with httpx.AsyncClient(base_url=str(client.base_url), headers=headers, trust_env=False) as uploader:
            assert await sync_policy(uploader, target, None, engine) == "rejected"
            assert not target.exists()
            assert await sync_policy(uploader, target, selected["digest"], engine) == "applied"
        before = target.read_bytes()
        async with httpx.AsyncClient(base_url="http://localhost/", transport=httpx.MockTransport(
            lambda _: httpx.Response(503),
        )) as offline:
            with pytest.raises(httpx.HTTPStatusError):
                await sync_policy(offline, target, selected["digest"], engine)
        assert target.read_bytes() == before

    asyncio.run(synchronize())
    assert client.get(f"agents/{agent_id}", headers=dashboard).json()["applied_policy"] == policy["version"]
    scenario = root / "budget"
    subprocess.run([sys.executable, str(REPO / "tests/native_phase2c.py"), "budget", "--out", str(scenario),
                    "--policy", str(target)], cwd=REPO, check=True, timeout=180)
    records = json.loads((scenario / "evidence.json").read_text())["events"]
    assert any(row["policyVersion"] == policy["version"] and row["reasonCode"] == "budget" for row in records)


@pytest.mark.postgres
def test_native_resolution_workflow(server):
    filename = os.getenv("FLOWGRID_PHASE2C_RESOLUTION")
    if not filename:
        pytest.skip("requires native remediation evidence")
    record = json.loads(Path(filename).read_text(encoding="utf-8"))
    assert record["remediationWritten"] and record["verificationArtifact"]
    assert record["protectedHashBefore"] == record["protectedHashAfter"]
    assert 0 in record["actualCommands"]
    events = record["events"]
    denied = next(event for event in events if event["reasonCode"] == "protected")
    posts = [event for event in events if event["sessionId"] == denied["sessionId"] and
             event["eventType"] == "PostToolUse" and event["toolName"] == "apply_patch" and
             event["executionStatus"] == "executed"]
    assert len(posts) >= 2

    client, (dashboard, _) = server
    agent_id, agent = enroll(client, dashboard)
    assert client.post("events/batch", headers=agent, json={"events": events}).status_code == 200
    available = [event for event in events if event["sessionId"] == denied["sessionId"] and
                 event["eventType"] in ("SessionStart", "PreToolUse", "PostModelRequest") and
                 event["eventId"] != denied["eventId"]]
    early = [available[0], denied, available[1], available[2]]
    route = f"incidents/{denied['incidentId']}/steps"
    for stage, source in zip(("understand", "locate", "verify", "find-solution", "implement", "test"),
                             [*early, *posts[:2]], strict=True):
        response = client.post(route, headers=dashboard, json={
            "agentId": agent_id, "stage": stage, "eventId": source["eventId"], "outcome": "pass",
        })
        assert response.status_code == 200
    assert response.json()["status"] == "resolved"
    detail = client.get(f"incidents/{denied['incidentId']}", headers=dashboard, params={"agent_id": agent_id}).json()
    assert len(detail["steps"]) == 6
    assert detail["steps"][-1]["stage"] == "test" and detail["steps"][-1]["outcome"] == "pass"
