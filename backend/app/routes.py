import asyncio
import re
import secrets
from datetime import timedelta
from typing import Annotated

from anyio import CancelScope
from fastapi import APIRouter, Header, HTTPException, Query, Request
from fastapi.responses import StreamingResponse
from sqlalchemy import case, cast, func, select, update, BigInteger
from sqlalchemy.dialects.postgresql import insert

from . import database as d
from .main import Agent, Dash, Db, IngestionAgent, require, session_scope, sse
from .profiling import response_ready
from .schemas import (
    Acknowledgment, Batch, BatchReceipt, Enrollment, EnrollmentReceipt, EventPage,
    Evidence, Heartbeat, HeartbeatReceipt, PolicyDelivery, PolicyWrite, STAGES,
)
from .services import assigned_policy, audit, canonical, connection, digest, ingest, now, publish, uid

router = APIRouter()
Limit = Annotated[int, Query(ge=1, le=100)]


class BoundedStream(StreamingResponse):
    async def stream_response(self, send):
        async def bounded_send(message):
            async with asyncio.timeout(10):
                await send(message)

        try:
            await super().stream_response(bounded_send)
        finally:
            await self.body_iterator.aclose()


async def rows(db, query):
    return [dict(row) for row in (await db.execute(query)).mappings()]


def scoped(table, workspace):
    return select(table).join(d.agents, table.c.agent_id == d.agents.c.id).where(
        d.agents.c.workspace_id == workspace)


async def one(db, query):
    row = (await db.execute(query)).mappings().first()
    if row is None:
        raise HTTPException(404, "not_found")
    return dict(row)


def agent_view(row, seconds):
    metadata = row.pop("metadata")
    status = connection(row, seconds)
    # This is release-level evidence, independent of the heartbeat.
    coverage = ["apply_patch"] if (metadata["harnessVersion"], metadata["pluginVersion"]) == ("0.172.0", "0.2.0") else []
    return {**row, **metadata, "connection": status, "verifiedReleaseCoverage": coverage,
            "credentialStatus": "revoked" if metadata.get("revoked") else
            "accepted-at-last-heartbeat" if row["heartbeat"] else "awaiting-heartbeat",
            "protectionState": "unknown", "approvalMode": "observation-only"}


@router.post("/agents/register", status_code=201, response_model=EnrollmentReceipt)
async def register(data: Enrollment, principal: Dash, db: Db):
    require(principal, "admin")
    agent = uid()
    token = "fga_" + secrets.token_urlsafe(32)
    await db.execute(d.agents.insert().values(id=agent, workspace_id=principal.workspace,
                                            metadata=data.model_dump()))
    await db.execute(d.credentials.insert().values(token_hash=digest(token), agent_id=agent))
    await audit(db, principal.workspace, principal.subject, "agent.registered", agent)
    await db.commit()
    return {"agentId": agent, "credential": token}


@router.delete("/agents/{agent_id}/credential", status_code=204)
async def revoke(agent_id: str, principal: Dash, db: Db):
    require(principal, "admin")
    agent = await one(db, select(d.agents).where(d.agents.c.id == agent_id, d.agents.c.workspace_id == principal.workspace))
    await db.execute(update(d.credentials).where(d.credentials.c.agent_id == agent_id).values(revoked_at=now()))
    await db.execute(select(d.workspaces.c.id).where(d.workspaces.c.id == principal.workspace).with_for_update())
    await db.execute(update(d.agents).where(d.agents.c.id == agent_id)
                     .values(metadata=agent["metadata"] | {"revoked": True}))
    await audit(db, principal.workspace, principal.subject, "agent.revoked", agent_id)
    await publish(db, principal.workspace, [("agent.disconnected", {"agentId": agent_id, "reason": "revoked"})])
    await db.commit()


@router.post("/agents/heartbeat", response_model=HeartbeatReceipt)
async def heartbeat(data: Heartbeat, request: Request, principal: Agent, db: Db):
    if data.expectedAgentId and data.expectedAgentId != principal.subject:
        raise HTTPException(403, "installation_mismatch")
    await db.execute(select(d.workspaces.c.id).where(d.workspaces.c.id == principal.workspace).with_for_update())
    agent = await one(db, select(d.agents).where(d.agents.c.id == principal.subject).with_for_update())
    if agent["metadata"].get("revoked"):
        raise HTTPException(401, "invalid_credential")
    seconds = request.app.state.heartbeat
    status = connection(agent, seconds)
    metadata = agent["metadata"] | {"backlog": data.backlog, "dropped": data.dropped}
    await db.execute(update(d.agents).where(d.agents.c.id == principal.subject)
                     .values(heartbeat=now(), degraded=data.degraded, metadata=metadata))
    current = "degraded" if data.degraded else "connected"
    if status != current:
        kind = "agent.connected" if current == "connected" else "health.updated"
        await publish(db, principal.workspace, [(kind, {"agentId": principal.subject, "connection": current})])
    await db.commit()
    return {"heartbeatSeconds": seconds, "connection": current}


@router.get("/agents/policy", response_model=PolicyDelivery | None)
async def get_agent_policy(principal: Agent, db: Db):
    return await assigned_policy(db, principal.workspace, principal.subject)


@router.post("/agents/policy/ack")
async def acknowledge(data: Acknowledgment, principal: Agent, db: Db):
    await db.execute(select(d.workspaces.c.id).where(d.workspaces.c.id == principal.workspace).with_for_update())
    assigned = await assigned_policy(db, principal.workspace, principal.subject)
    if not assigned or any(assigned[key] != getattr(data, key) for key in ("policyId", "version", "digest")):
        raise HTTPException(409, "policy_assignment_changed")
    values = {"policy_status": data.status}
    agent = await one(db, select(d.agents).where(d.agents.c.id == principal.subject))
    if agent["metadata"].get("revoked"):
        raise HTTPException(401, "invalid_credential")
    if data.status == "applied":
        values["applied_policy"] = data.version
        values["metadata"] = agent["metadata"] | {"appliedPolicyId": data.policyId, "appliedPolicyDigest": data.digest}
    changed = any(agent[key] != value for key, value in values.items())
    if changed:
        await db.execute(update(d.agents).where(d.agents.c.id == principal.subject).values(**values))
        await audit(db, principal.workspace, principal.subject, "policy." + data.status, data.policyId)
        if data.status == "applied":
            await publish(db, principal.workspace, [("policy.applied", {
                "agentId": principal.subject, "policyId": data.policyId, "version": data.version,
            })])
    await db.commit()
    return {"status": data.status}


@router.get("/agents")
async def list_agents(request: Request, principal: Dash, db: Db, limit: Limit = 50):
    result = await rows(db, select(d.agents).where(d.agents.c.workspace_id == principal.workspace)
                        .order_by(d.agents.c.id).limit(limit))
    return [agent_view(row, request.app.state.heartbeat) for row in result]


@router.get("/agents/{agent_id}")
async def get_agent(agent_id: str, request: Request, principal: Dash, db: Db):
    row = await one(db, select(d.agents).where(d.agents.c.id == agent_id, d.agents.c.workspace_id == principal.workspace))
    return agent_view(row, request.app.state.heartbeat)


@router.post("/events/batch", response_model=BatchReceipt)
async def batch(data: Batch, principal: IngestionAgent, db: Db):
    result = await ingest(db, principal.workspace, principal.subject, data.events)
    response_ready()
    return result


@router.get("/events", response_model=EventPage)
async def get_events(principal: Dash, db: Db, after: Annotated[int, Query(ge=0, le=2**63 - 1)] = 0,
                     limit: Limit = 50):
    columns = [column for column in d.events.c if column.name not in {"sequence", "published_sequence"}]
    result = await rows(db, scoped(d.events, principal.workspace).with_only_columns(
        *columns, d.events.c.published_sequence.label("sequence"),
    ).where(d.events.c.published_sequence > after).order_by(d.events.c.published_sequence).limit(limit))
    return {"items": result, "nextCursor": result[-1]["sequence"] if result else after}


@router.get("/events/stream", response_class=StreamingResponse)
async def event_stream(request: Request, principal: Dash, db: Db,
                       last_event_id: Annotated[str | None, Header()] = None):
    if last_event_id is not None and not re.fullmatch(r"[0-9]{1,19}", last_event_id):
        raise HTTPException(400, "invalid_stream_cursor")
    scope = d.stream.c.workspace_id == principal.workspace
    high = await db.scalar(select(d.workspaces.c.stream_head).where(d.workspaces.c.id == principal.workspace))
    low = await db.scalar(select(func.min(d.stream.c.cursor)).where(scope))
    cursor = int(last_event_id) if last_event_id is not None else high
    if cursor < (low - 1 if low is not None else high) or cursor > high:
        raise HTTPException(409, "stream_reset_required")
    await db.rollback()
    slots = request.app.state.stream_slots
    if slots.locked():
        raise HTTPException(503, "stream_capacity")
    await slots.acquire()

    async def page_at(position):
        async with session_scope(request.app.state.db) as reader:
            active = await reader.scalar(select(d.memberships.c.user_id).join(d.users)
                                         .where(d.memberships.c.user_id == principal.subject,
                                                d.memberships.c.workspace_id == principal.workspace,
                                                ~d.users.c.revoked))
            if not active:
                return None, None
            page = await rows(reader, select(d.stream).where(scope, d.stream.c.cursor > position)
                              .order_by(d.stream.c.cursor).limit(50))
            bounds = None if page else (await reader.execute(
                select(d.workspaces.c.stream_head, select(func.min(d.stream.c.cursor))
                       .where(scope).scalar_subquery())
                .where(d.workspaces.c.id == principal.workspace))).one()
            return page, bounds

    async def messages():
        nonlocal cursor
        loops = 0
        try:
            yield sse(cursor, "stream.ready", {"cursor": cursor})
            while loops < 1200 and not await request.is_disconnected():
                task = asyncio.create_task(page_at(cursor))
                try:
                    page, bounds = await asyncio.shield(task)
                except asyncio.CancelledError:
                    # Allow the database operation to return its connection on client disconnect.
                    with CancelScope(shield=True):
                        await asyncio.gather(task, return_exceptions=True)
                    raise
                if page is None:
                    break
                if (page and page[0]["cursor"] != cursor + 1) or (
                    bounds and bounds[0] > cursor and (bounds[1] is None or bounds[1] > cursor + 1)
                ):
                    yield "event: stream.reset\ndata: {}\n\n"
                    break
                for item in page:
                    cursor = item["cursor"]
                    yield sse(cursor, item["kind"], item["payload"])
                if not page and loops % 40 == 0:
                    yield ": keep-alive\n\n"
                loops += 1
                if len(page) < 50:
                    await asyncio.sleep(0.25)
        finally:
            slots.release()

    return BoundedStream(messages(), media_type="text/event-stream",
                         headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"})


@router.get("/sessions")
async def list_sessions(principal: Dash, db: Db, limit: Limit = 50):
    return await rows(db, scoped(d.sessions, principal.workspace).order_by(d.sessions.c.first_seen.desc()).limit(limit))


@router.get("/sessions/{session_id}")
async def get_session(session_id: str, agent_id: str, principal: Dash, db: Db):
    return await one(db, scoped(d.sessions, principal.workspace).where(d.sessions.c.id == session_id,
                                                                      d.sessions.c.agent_id == agent_id))


@router.get("/sessions/{session_id}/tools")
async def list_tools(session_id: str, agent_id: str, principal: Dash, db: Db, limit: Limit = 50):
    await get_session(session_id, agent_id, principal, db)
    return await rows(db, scoped(d.tools, principal.workspace)
                      .where(d.tools.c.session_id == session_id, d.tools.c.agent_id == agent_id)
                      .order_by(d.tools.c.id).limit(limit))


@router.get("/policies")
async def list_policies(principal: Dash, db: Db, limit: Limit = 50):
    return await rows(db, select(d.policies).where(d.policies.c.workspace_id == principal.workspace)
                      .order_by(d.policies.c.id).limit(limit))


@router.get("/policies/{policy_id}/versions")
async def history(policy_id: str, principal: Dash, db: Db, limit: Limit = 50):
    return await rows(db, select(d.versions).join(d.policies).where(
        d.policies.c.workspace_id == principal.workspace, d.versions.c.policy_id == policy_id)
        .order_by(d.versions.c.created_at.desc()).limit(limit))


async def save_policy(data, policy_id, principal, db, create):
    require(principal, "admin")
    await db.execute(select(d.workspaces.c.id).where(d.workspaces.c.id == principal.workspace).with_for_update())
    if create:
        if not data.name or not data.configuration:
            raise HTTPException(422, "policy_name_and_configuration_required")
        await db.execute(d.policies.insert().values(id=policy_id, workspace_id=principal.workspace,
                         name=data.name, current_version=data.configuration.version, active=data.active is True))
    else:
        await one(db, select(d.policies).where(d.policies.c.id == policy_id,
                                             d.policies.c.workspace_id == principal.workspace))
        changes = {key: value for key in ("name", "active") if (value := getattr(data, key)) is not None}
        if data.configuration:
            changes["current_version"] = data.configuration.version
        if changes:
            await db.execute(update(d.policies).where(d.policies.c.id == policy_id).values(**changes))
    if data.configuration:
        config = data.configuration.model_dump(exclude_none=True)
        result = await db.execute(insert(d.versions).values(policy_id=policy_id, id=data.configuration.version,
                                  digest=digest(canonical(config)), configuration=config)
                                  .on_conflict_do_nothing().returning(d.versions.c.id))
        if result.scalar_one_or_none() is None:
            raise HTTPException(409, "policy_version_exists")
    if data.target is not None:
        if data.target != "workspace":
            await one(db, select(d.agents).where(d.agents.c.workspace_id == principal.workspace,
                                               d.agents.c.id == data.target))
        await db.execute(insert(d.assignments).values(workspace_id=principal.workspace,
                         target="*" if data.target == "workspace" else data.target, policy_id=policy_id)
                         .on_conflict_do_update(index_elements=["workspace_id", "target"], set_={"policy_id": policy_id}))
    await audit(db, principal.workspace, principal.subject, "policy.updated", policy_id)
    await publish(db, principal.workspace, [("policy.updated", {"policyId": policy_id})])
    await db.commit()
    return {"policyId": policy_id}


@router.post("/policies", status_code=201)
async def create_policy(data: PolicyWrite, principal: Dash, db: Db):
    return await save_policy(data, uid(), principal, db, True)


@router.patch("/policies/{policy_id}")
async def edit_policy(policy_id: str, data: PolicyWrite, principal: Dash, db: Db):
    return await save_policy(data, policy_id, principal, db, False)


@router.get("/incidents")
async def list_incidents(principal: Dash, db: Db, limit: Limit = 50):
    return await rows(db, scoped(d.incidents, principal.workspace).order_by(d.incidents.c.created_at.desc()).limit(limit))


@router.get("/incidents/{incident_id}")
async def get_incident(incident_id: str, agent_id: str, principal: Dash, db: Db):
    incident = await one(db, scoped(d.incidents, principal.workspace).where(d.incidents.c.id == incident_id,
                                                                          d.incidents.c.agent_id == agent_id))
    incident["steps"] = await rows(db, select(d.steps).where(d.steps.c.agent_id == agent_id,
                                                             d.steps.c.incident_id == incident_id)
                                   .order_by(d.steps.c.created_at, d.steps.c.id))
    return incident


@router.post("/incidents/{incident_id}/steps")
async def record_step(incident_id: str, data: Evidence, principal: Dash, db: Db):
    require(principal, "admin", "operator")
    selector = (d.incidents.c.id == incident_id, d.incidents.c.agent_id == data.agentId)
    incident = await one(db, scoped(d.incidents, principal.workspace).where(*selector).with_for_update(of=d.incidents))
    if incident["status"] != "open" or STAGES[incident["stage"]] != data.stage:
        raise HTTPException(409, "invalid_transition")
    evidence = await one(db, scoped(d.events, principal.workspace).where(
        d.events.c.agent_id == data.agentId, d.events.c.id == data.eventId,
        d.events.c.session_id == incident["session_id"]))
    if data.stage in {"implement", "test"} and (evidence["kind"] != "PostToolUse" or
            evidence["payload"]["executionStatus"] != ("executed" if data.outcome == "pass" else "failed")):
        raise HTTPException(409, "incompatible_evidence")
    result = await db.execute(insert(d.steps).values(id=uid(), agent_id=data.agentId,
                             actor_id=principal.subject, incident_id=incident_id, stage=data.stage,
                             event_id=data.eventId, outcome=data.outcome).on_conflict_do_nothing()
                              .returning(d.steps.c.id))
    if result.scalar_one_or_none() is None:
        raise HTTPException(409, "evidence_already_used")
    stage = incident["stage"] + (data.outcome == "pass")
    failures = incident["failures"] + (data.outcome == "fail")
    status = "resolved" if stage == len(STAGES) else "escalated" if failures >= 3 else "open"
    await db.execute(update(d.incidents).where(*selector)
                     .values(stage=stage, failures=failures, status=status, updated_at=now()))
    await audit(db, principal.workspace, principal.subject, "incident.step", incident_id)
    await publish(db, principal.workspace, [("incident.updated", {"agentId": data.agentId,
                                                                  "incidentId": incident_id, "status": status})])
    await db.commit()
    return {"stage": stage, "status": status, "failures": failures}


@router.get("/approvals")
async def list_approvals(principal: Dash, db: Db, limit: Limit = 50):
    return await rows(db, scoped(d.approvals, principal.workspace).order_by(d.approvals.c.observed_at.desc()).limit(limit))


@router.get("/audit-logs")
async def list_audits(principal: Dash, db: Db, limit: Limit = 50):
    require(principal, "admin")
    return await rows(db, select(d.audits).where(d.audits.c.workspace_id == principal.workspace)
                      .order_by(d.audits.c.created_at.desc()).limit(limit))


@router.get("/analytics/overview")
async def analytics(request: Request, principal: Dash, db: Db):
    workspace = principal.workspace
    seconds = request.app.state.heartbeat
    clock = now()
    scope = select(d.agents.c.id).where(d.agents.c.workspace_id == workspace)
    metrics = {}
    for table, counts in (
        (d.agents, {"registeredAgents": None, "connectedAgents": (d.agents.c.heartbeat >= clock - timedelta(seconds=seconds * 3)) & ~d.agents.c.degraded & ~d.agents.c.metadata.contains({"revoked": True})}),
        (d.sessions, {"historicalSessions": None, "activeSessions": d.sessions.c.started_at.is_not(None) & (d.sessions.c.ended_at.is_(None) | (d.sessions.c.ended_at < d.sessions.c.started_at))}),
        (d.tools, {"observedToolCalls": None, "allowedDecisions": d.tools.c.decision == "allow",
                   "blockedDecisions": d.tools.c.decision == "deny",
                   "successfulExecutions": d.tools.c.execution_status == "executed",
                   "failedExecutions": d.tools.c.execution_status == "failed"}),
        (d.incidents, {"openIncidents": d.incidents.c.status != "resolved", "resolvedIncidents": d.incidents.c.status == "resolved"}),
        (d.policies, {"activePolicies": d.policies.c.active}),
    ):
        filter_ = table.c.workspace_id == workspace if "workspace_id" in table.c else table.c.agent_id.in_(scope)
        columns = [func.count().label(name) if condition is None else func.count().filter(condition).label(name)
                   for name, condition in counts.items()]
        metrics.update((await db.execute(select(*columns).select_from(table).where(filter_))).mappings().one())
    for out, table, column in (("incidentSeverity", d.incidents, d.incidents.c.severity),
                               ("toolCategories", d.tools, d.tools.c.category)):
        found = (await db.execute(select(column, func.count()).where(table.c.agent_id.in_(scope))
                                  .group_by(column))).all()
        metrics[out] = {key or "unknown": count for key, count in found}
    payload = d.events.c.payload
    observed = (await db.execute(select(
        func.avg(cast(payload["durationMs"].astext, BigInteger)).label("meanExecutionDurationMs"),
        func.sum(cast(payload["tokenUsage"]["input"].astext, BigInteger)).label("inputTokens"),
        func.sum(cast(payload["tokenUsage"]["output"].astext, BigInteger)).label("outputTokens"),
        func.avg(case((d.events.c.received_at >= d.events.c.occurred_at,
                       func.extract("epoch", d.events.c.received_at - d.events.c.occurred_at) * 1000))).label("meanIngestionLatencyMs"),
    ).where(d.events.c.agent_id.in_(scope)))).mappings().one()
    metrics.update(observed)
    health = (await db.execute(select(d.agents.c.heartbeat, d.agents.c.degraded, d.agents.c.metadata)
                               .where(d.agents.c.workspace_id == workspace))).mappings()
    metrics["connectionHealth"] = {state: 0 for state in ("connected", "disconnected", "stale", "unknown", "degraded")}
    for row in health:
        metrics["connectionHealth"][connection(row, seconds, clock)] += 1
    return metrics
