import hashlib
import json
from datetime import UTC, datetime
from uuid import uuid4

from fastapi import HTTPException
from sqlalchemy import BigInteger, String, cast, column, func, literal, select, text, update
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import insert

from . import database as d
from .profiling import phase


def now():
    return datetime.now(UTC)


def uid():
    return uuid4().hex


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def canonical(configuration):
    return json.dumps(configuration, sort_keys=True, ensure_ascii=False, separators=(",", ":"))


async def audit(db, workspace, actor, action, subject):
    await db.execute(d.audits.insert().values(id=uid(), workspace_id=workspace, actor_id=actor,
                                           action=action, subject_id=subject))


async def publish(db, workspace, items, *, agent=None, event_ids=()):
    if not items:
        return
    head = (update(d.workspaces).where(d.workspaces.c.id == workspace)
            .values(stream_head=d.workspaces.c.stream_head + len(items))
            .returning(d.workspaces.c.id, d.workspaces.c.stream_head).cte("head"))
    records = (func.jsonb_to_recordset(literal([
        {"ordinal": index, "kind": kind, "payload": payload}
        for index, (kind, payload) in enumerate(items, 1)
    ], type_=JSONB)).table_valued(column("ordinal", BigInteger), column("kind", String),
                                  column("payload", JSONB)).render_derived(with_types=True))
    statement = d.stream.insert().from_select(
        ["workspace_id", "cursor", "kind", "payload"],
        select(head.c.id, head.c.stream_head - len(items) + cast(records.c.ordinal, BigInteger),
               records.c.kind, records.c.payload).select_from(head.join(records, literal(True))),
    )
    if event_ids:
        # Referencing head ensures allocation happens after acquiring the workspace lock.
        in_order = (select(d.events.c.sequence, func.nextval(text("'event_publication_sequence'")).label("cursor"))
                    .select_from(d.events.join(head, head.c.id == workspace)))
        in_order = in_order.where(d.events.c.agent_id == agent, d.events.c.id.in_(event_ids))
        in_order = in_order.order_by(d.events.c.sequence).cte("publication").prefix_with("MATERIALIZED")
        assigned = (update(d.events).where(d.events.c.sequence == in_order.c.sequence)
                    .values(published_sequence=in_order.c.cursor).cte("assign_event_cursors"))
        statement = statement.add_cte(assigned)
    await db.execute(statement)


async def assigned_policy(db, workspace, agent):
    result = await db.execute(
        select(d.policies.c.id.label("policyId"), d.versions.c.id.label("version"),
               d.versions.c.configuration, d.versions.c.digest)
        .select_from(d.assignments.join(d.policies, d.policies.c.id == d.assignments.c.policy_id)
                     .join(d.versions, (d.versions.c.policy_id == d.policies.c.id)
                           & (d.versions.c.id == d.policies.c.current_version)))
        .where(d.assignments.c.workspace_id == workspace, d.policies.c.workspace_id == workspace,
               d.assignments.c.target.in_([agent, "*"]), d.policies.c.active)
        .order_by((d.assignments.c.target == agent).desc()).limit(1)
    )
    row = result.mappings().first()
    if not row:
        return None
    payload = dict(row)
    payload["configurationText"] = canonical(payload.pop("configuration"))
    return payload


def connection(row, seconds, clock=None):
    if row.get("metadata", {}).get("revoked"):
        return "disconnected"
    if row["heartbeat"] is None:
        return "unknown"
    age = ((clock or now()) - row["heartbeat"]).total_seconds()
    if age > seconds * 6:
        return "disconnected"
    if age > seconds * 3:
        return "stale"
    return "degraded" if row["degraded"] else "connected"


EVENT_NAMES = {
    "SessionStart": "session.started", "SessionEnd": "session.ended",
    "PermissionRequest": "approval.observed", "PostModelRequest": "model.observed",
}
STATUSES = {"allowed": "tool.allowed", "blocked": "tool.blocked", "executed": "tool.executed",
            "failed": "tool.failed", "unknown": "tool.observed"}
RECOMMENDATIONS = {
    "destructive": "Select an authorized operation that preserves the resource.",
    "sensitive": "Use a synthetic fixture or a sanitized configuration example.",
    "protected": "Use an authorized fixture or ask the resource owner for review.",
    "boundary": "Select a resource inside the authorized workspace.",
    "tool": "Use an authorized tool with verified coverage.",
    "repeat": "Review the previous result before repeating the operation.",
    "budget": "Review the session limit with the operator.",
    "approval": "Use a supported native approval workflow with operator review.",
}


async def ingest(db, workspace, agent, batch):
    notices = []
    unique = {}
    for event in batch:
        payload = event.model_dump(mode="json", exclude={"labTaskId"} if event.labTaskId is None else None)
        if event.eventId in unique and unique[event.eventId][1] != payload:
            raise HTTPException(409, "event_id_conflict")
        unique[event.eventId] = (event, payload)
    with phase("insert"):
        result = await db.execute(insert(d.events).values([
            {"agent_id": agent, "id": event.eventId, "session_id": event.sessionId,
             "tool_call_id": event.toolCallId, "kind": event.eventType, "occurred_at": event.occurred, "payload": payload}
            for event, payload in unique.values()
        ]).on_conflict_do_nothing(index_elements=["agent_id", "id"]).returning(d.events.c.id))
        inserted = set(result.scalars())
    with phase("dedup"):
        duplicates = set(unique) - inserted
        if duplicates:
            existing = await db.execute(select(d.events.c.id, d.events.c.payload).where(
                d.events.c.agent_id == agent, d.events.c.id.in_(duplicates)))
            if any(payload != unique[event_id][1] for event_id, payload in existing):
                raise HTTPException(409, "event_id_conflict")
    fresh = [pair for event_id, pair in unique.items() if event_id in inserted]
    with phase("sessions"):
        session_updates = {}
        for event, _ in fresh:
            timestamp = event.occurred
            summary = session_updates.setdefault(event.sessionId, {
                "agent_id": agent, "id": event.sessionId, "first_seen": timestamp,
                "started_at": None, "ended_at": None,
            })
            summary["first_seen"] = min(summary["first_seen"], timestamp)
            if event.eventType == "SessionStart":
                summary["started_at"] = max(summary["started_at"] or timestamp, timestamp)
            if event.eventType == "SessionEnd":
                summary["ended_at"] = max(summary["ended_at"] or timestamp, timestamp)
        if session_updates:
            session_insert = insert(d.sessions).values(list(session_updates.values()))
            await db.execute(session_insert.on_conflict_do_update(index_elements=["agent_id", "id"], set_={
                "first_seen": func.least(d.sessions.c.first_seen, session_insert.excluded.first_seen),
                "started_at": func.greatest(d.sessions.c.started_at, session_insert.excluded.started_at),
                "ended_at": func.greatest(d.sessions.c.ended_at, session_insert.excluded.ended_at),
            }))
    for event, payload in fresh:
        if event.toolCallId:
            proposed = event.eventType == "PreToolUse"
            executed = event.eventType == "PostToolUse"
            changes = {}
            if proposed:
                changes = {"decision": event.decision, "decision_at": event.occurred,
                           "category": event.actionCategory}
                previous = d.tools.c.decision_at
            elif executed:
                changes = {"execution_status": event.executionStatus, "execution_at": event.occurred}
                previous = d.tools.c.execution_at
            statement = insert(d.tools).values(agent_id=agent, id=event.toolCallId,
                                               session_id=event.sessionId, **changes)
            if changes:
                statement = statement.on_conflict_do_update(
                    index_elements=["agent_id", "id"], set_=changes,
                    where=(d.tools.c.session_id == event.sessionId) &
                    (previous.is_(None) | (previous < event.occurred)),
                )
            else:
                statement = statement.on_conflict_do_nothing()
            await db.execute(statement)
            session_id = await db.scalar(select(d.tools.c.session_id)
                                         .where(d.tools.c.agent_id == agent, d.tools.c.id == event.toolCallId))
            if session_id != event.sessionId:
                raise HTTPException(409, "tool_session_conflict")
        kind = EVENT_NAMES.get(event.eventType) or STATUSES[event.executionStatus]
        if event.eventType == "PreToolUse":
            notices.append(("tool.observed", {"eventId": event.eventId, "agentId": agent,
                                              "toolCallId": event.toolCallId, "sessionId": event.sessionId}))
        notices.append((kind, {"agentId": agent, **payload}))
        if event.eventType == "PermissionRequest":
            await db.execute(d.approvals.insert().values(agent_id=agent, id=event.eventId,
                             session_id=event.sessionId, tool_call_id=event.toolCallId, observed_at=event.occurred))
        with phase("incidents"):
            if event.incidentId:
                incident = await db.execute(insert(d.incidents).values(
                    agent_id=agent, id=event.incidentId, session_id=event.sessionId, event_id=event.eventId,
                    status="open", severity=event.severity, stage=0, failures=0,
                    details={k: payload[k] for k in ("policyId", "policyVersion", "reasonCode", "sanitizedResource",
                                                      "toolCallId")} | {
                        "recommendation": RECOMMENDATIONS.get(event.reasonCode, "Review local policy and observed evidence."),
                    }, created_at=event.occurred, updated_at=now(),
                ).on_conflict_do_nothing(index_elements=["agent_id", "id"]).returning(d.incidents.c.id))
                if incident.scalar_one_or_none():
                    notices.append(("incident.created", {"agentId": agent, "incidentId": event.incidentId,
                                                         "eventId": event.eventId, "severity": event.severity}))
                else:
                    original_id = await db.scalar(select(d.incidents.c.event_id).where(
                        d.incidents.c.agent_id == agent, d.incidents.c.id == event.incidentId))
                    if original_id != event.eventId:
                        raise HTTPException(409, "incident_id_conflict")
    with phase("publish"):
        await publish(db, workspace, notices, agent=agent, event_ids=inserted)
    with phase("commit"):
        await db.commit()
    return {"acknowledged": list(unique), "inserted": len(inserted)}
