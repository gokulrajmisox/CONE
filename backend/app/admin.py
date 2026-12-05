import argparse
import asyncio
import os
import secrets
from datetime import timedelta

from dotenv import load_dotenv
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import async_sessionmaker

from . import database as d
from .services import digest, now, uid


async def main():
    load_dotenv()
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=["bootstrap", "prune-events"])
    args = parser.parse_args()
    engine = d.engine_for(os.environ["DATABASE_URL"])
    try:
        async with async_sessionmaker(engine)() as db, db.begin():
            if args.action == "bootstrap":
                organization, workspace, user = uid(), uid(), uid()
                token = "fgd_" + secrets.token_urlsafe(32)
                await db.execute(d.organizations.insert().values(id=organization, name="Flowgrid"))
                await db.execute(d.workspaces.insert().values(id=workspace, organization_id=organization,
                                                             name="AgentGuard"))
                await db.execute(d.users.insert().values(id=user, token_hash=digest(token)))
                await db.execute(d.memberships.insert().values(user_id=user, workspace_id=workspace, role="admin"))
            else:
                days = int(os.getenv("EVENT_RETENTION_DAYS", "30"))
                if not 1 <= days <= 365:
                    raise ValueError("Invalid EVENT_RETENTION_DAYS")
                cutoff = now() - timedelta(days=days)
                incident = select(d.incidents.c.id).where(d.incidents.c.agent_id == d.events.c.agent_id,
                                                          d.incidents.c.event_id == d.events.c.id)
                evidence = select(d.steps.c.id).where(d.steps.c.agent_id == d.events.c.agent_id,
                                                      d.steps.c.event_id == d.events.c.id)
                approval = select(d.approvals.c.id).where(d.approvals.c.agent_id == d.events.c.agent_id,
                                                          d.approvals.c.id == d.events.c.id)
                await db.execute(delete(d.events).where(d.events.c.received_at < cutoff,
                                                       ~incident.exists(), ~evidence.exists(), ~approval.exists()))
                await db.execute(delete(d.stream).where(d.stream.c.created_at < cutoff))
        if args.action == "bootstrap":
            print("Workspace:", workspace)
            print("Dashboard credential (shown once):", token)
    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
