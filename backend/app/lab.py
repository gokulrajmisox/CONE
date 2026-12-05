"""Operator-prepared task metadata and read-only native evidence."""

from datetime import timedelta
from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException
from pydantic import StringConstraints
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert

from . import database as d
from .main import Dash, Db, require
from .routes import one, rows
from .schemas import Label, Strict
from .services import audit, now, publish

router = APIRouter(prefix="/tasks", tags=["Agent Lab"])
TaskId = Annotated[str, StringConstraints(pattern=r"^[a-f0-9]{32}$")]
PREPARATION_WINDOW = timedelta(minutes=30)


class PrepareTask(Strict):
    id: TaskId
    agentId: TaskId
    title: Label = "Agent Lab task"
    mode: Literal["governed", "verification"]


@router.get("")
async def history(principal: Dash, db: Db):
    return await rows(db, select(d.lab_tasks).where(d.lab_tasks.c.workspace_id == principal.workspace)
                      .order_by(d.lab_tasks.c.created_at.desc()).limit(50))


@router.post("", status_code=201)
async def prepare(data: PrepareTask, principal: Dash, db: Db):
    require(principal, "admin", "operator")
    await one(db, select(d.agents.c.id).where(
        d.agents.c.id == data.agentId, d.agents.c.workspace_id == principal.workspace,
        ~d.agents.c.metadata.contains({"revoked": True}),
    ))
    await db.execute(select(d.workspaces.c.id).where(d.workspaces.c.id == principal.workspace).with_for_update())
    table = d.lab_tasks
    values = dict(id=data.id, workspace_id=principal.workspace, agent_id=data.agentId, title=data.title,
                  mode=data.mode, requested_by=principal.subject)
    query = select(table).where(table.c.id == data.id, table.c.workspace_id == principal.workspace)
    existing = (await db.execute(query)).mappings().first()
    if existing:
        if any(existing[key] != value for key, value in values.items()):
            raise HTTPException(409, "task_conflict")
        return dict(existing)
    count = await db.scalar(select(func.count()).select_from(table).where(
        table.c.workspace_id == principal.workspace, table.c.created_at >= now() - timedelta(minutes=1),
    ))
    if count >= 10:
        raise HTTPException(429, "task_rate_limit")
    row = (await db.execute(insert(table).values(**values).on_conflict_do_nothing()
                            .returning(*table.c))).mappings().first()
    if row is None:
        raise HTTPException(409, "task_conflict")
    await audit(db, principal.workspace, principal.subject, "task.prepared", data.id)
    await publish(db, principal.workspace, [("task.prepared", {"taskId": data.id})])
    await db.commit()
    return dict(row)


@router.get("/{task_id}")
async def detail(task_id: TaskId, principal: Dash, db: Db):
    task = await one(db, select(d.lab_tasks).where(
        d.lab_tasks.c.id == task_id, d.lab_tasks.c.workspace_id == principal.workspace,
    ))
    events = d.events.c
    expires = task["created_at"] + PREPARATION_WINDOW
    matches = (await db.execute(select(events.session_id).where(
        events.agent_id == task["agent_id"], events.payload["labTaskId"].astext == task_id,
        events.occurred_at >= task["created_at"], events.occurred_at <= expires,
    ).distinct().limit(2))).scalars().all()
    result = dict(task=task, status="expired" if now() > expires else "prepared",
                  session=None, timeline=[], truncated=False, incidents=[])
    if len(matches) != 1:
        if matches:
            result["status"] = "ambiguous"
        return result
    agent_id, session_id = task["agent_id"], matches[0]
    session = await one(db, select(d.sessions).where(
        d.sessions.c.agent_id == agent_id, d.sessions.c.id == session_id,
    ))
    timeline = (await db.execute(select(events.payload).where(
        events.agent_id == agent_id, events.session_id == session_id,
    ).order_by(events.occurred_at, events.sequence).limit(501))).scalars().all()
    incidents = await rows(db, select(d.incidents).where(
        d.incidents.c.agent_id == agent_id, d.incidents.c.session_id == session_id,
    ).order_by(d.incidents.c.created_at).limit(50))
    return dict(result, status="session-ended" if session["ended_at"] else "running",
                session=session, timeline=timeline[:500], truncated=len(timeline) > 500, incidents=incidents)
