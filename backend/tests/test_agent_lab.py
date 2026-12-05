from uuid import uuid4

import pytest

from test_backend import enroll, event, id_for, server as server


@pytest.mark.postgres
def test_task_preparation_privacy_and_session_binding(server):
    client, (primary, secondary) = server
    agent, installed = enroll(client, primary)
    other_agent, other_installation = enroll(client, secondary)
    mismatch = client.post("agents/heartbeat", headers=installed, json={"expectedAgentId": other_agent})
    assert mismatch.status_code == 403
    assert mismatch.json()["detail"] == "installation_mismatch"
    assert client.get(f"agents/{agent}", headers=primary).json()["heartbeat"] is None
    assert client.post("agents/heartbeat", headers=installed, json={"expectedAgentId": agent}).status_code == 200
    task = uuid4().hex
    body = {"id": task, "agentId": agent, "mode": "verification"}
    assert client.post("tasks", json=body).status_code == 401
    assert client.post("tasks", headers=primary, json=body | {"instructions": "private"}).status_code == 422
    assert client.post("tasks", headers=primary, json=body | {"agentId": other_agent}).status_code == 404
    first = client.post("tasks", headers=primary, json=body)
    assert first.status_code == 201
    assert client.post("tasks", headers=primary, json=body).json() == first.json()
    endpoint = f"tasks/{task}"
    assert client.get(endpoint, headers=secondary).status_code == 404

    def upload(credential, *items):
        assert client.post("events/batch", headers=credential, json={"events": items}).status_code == 200

    upload(other_installation, event("other-installation", labTaskId=task))
    upload(installed, event("unrelated", sessionId=id_for("unrelated-session")))
    assert client.get(endpoint, headers=primary).json()["status"] == "prepared"
    upload(installed, event("tagged", labTaskId=task))
    assert client.get(endpoint, headers=primary).json()["status"] == "running"
    upload(installed, event("lab-complete", "SessionEnd"))
    record = client.get(endpoint, headers=primary).json()
    assert record["status"] == "session-ended"
    assert [row["eventType"] for row in record["timeline"]] == ["SessionStart", "SessionEnd"]
    upload(installed, event("duplicate-launch", labTaskId=task, sessionId=id_for("duplicate-session")))
    assert client.get(endpoint, headers=primary).json()["status"] == "ambiguous"
