import ssl

from sqlalchemy import (
    BigInteger, Boolean, DateTime, ForeignKey, ForeignKeyConstraint, Identity, Index, Integer,
    MetaData, String, Table, Column, UniqueConstraint, func,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy.pool import NullPool

metadata = MetaData()


def table(name, *columns):
    return Table(name, metadata, *columns)


def key(name="id"):
    return Column(name, String(64), primary_key=True)


def ref(name, target, *, primary=False):
    return Column(name, ForeignKey(target), nullable=False, primary_key=primary)


def utc(name, *, nullable=False, default=False):
    return Column(name, DateTime(timezone=True), nullable=nullable,
                  server_default=func.now() if default else None)


organizations = table("organizations", key(), Column("name", String(80), nullable=False))
users = table("users", key(), Column("token_hash", String(64), unique=True, nullable=False),
              Column("revoked", Boolean, nullable=False, server_default="false"))
workspaces = table("workspaces", key(), ref("organization_id", "organizations.id"),
                   Column("name", String(80), nullable=False),
                   Column("stream_head", BigInteger, nullable=False, server_default="0"))
memberships = table("memberships", ref("user_id", "users.id", primary=True),
                    ref("workspace_id", "workspaces.id", primary=True),
                    Column("role", String(12), nullable=False))
agents = table("agents", key(), ref("workspace_id", "workspaces.id"), Column("metadata", JSONB, nullable=False),
               utc("heartbeat", nullable=True), Column("degraded", Boolean, nullable=False, server_default="false"),
               Column("applied_policy", String(64)), Column("policy_status", String(16)))
credentials = table("agent_credentials", key("token_hash"), ref("agent_id", "agents.id"),
                    utc("revoked_at", nullable=True))
lab_tasks = table("lab_tasks", key(), ref("workspace_id", "workspaces.id"),
                  ref("agent_id", "agents.id"), ref("requested_by", "users.id"),
                  Column("title", String(80), nullable=False), Column("mode", String(16), nullable=False),
                  utc("created_at", default=True))
Index("ix_lab_tasks_workspace_created", lab_tasks.c.workspace_id, lab_tasks.c.created_at)
sessions = table("sessions", ref("agent_id", "agents.id", primary=True), key(),
                 utc("first_seen"), utc("started_at", nullable=True), utc("ended_at", nullable=True))
tools = table("tool_calls", ref("agent_id", "agents.id", primary=True), key(),
              Column("session_id", String(64), nullable=False), Column("decision", String(8)),
              Column("execution_status", String(20)), utc("decision_at", nullable=True),
              utc("execution_at", nullable=True), Column("category", String(8)))
events = table("events", Column("sequence", BigInteger, Identity(), primary_key=True),
               Column("published_sequence", BigInteger),
               ref("agent_id", "agents.id"), Column("id", String(64), nullable=False),
               Column("session_id", String(64), nullable=False), Column("tool_call_id", String(64)),
               Column("kind", String(24), nullable=False), utc("occurred_at"), utc("received_at", default=True),
               Column("payload", JSONB, nullable=False), UniqueConstraint("agent_id", "id"))
policies = table("policies", key(), ref("workspace_id", "workspaces.id"),
                 Column("name", String(80), nullable=False), Column("active", Boolean, nullable=False),
                 Column("current_version", String(64), nullable=False))
versions = table("policy_versions", ref("policy_id", "policies.id", primary=True), key(),
                 Column("digest", String(64), nullable=False), Column("configuration", JSONB, nullable=False),
                 utc("created_at", default=True))
assignments = table("policy_assignments", ref("workspace_id", "workspaces.id", primary=True),
                    key("target"), ref("policy_id", "policies.id"))
incidents = table("incidents", ref("agent_id", "agents.id", primary=True), key(),
                  Column("session_id", String(64), nullable=False), Column("event_id", String(64), nullable=False),
                  Column("status", String(12), nullable=False), Column("severity", String(8), nullable=False),
                  Column("stage", Integer, nullable=False), Column("failures", Integer, nullable=False),
                  Column("details", JSONB, nullable=False), utc("created_at"), utc("updated_at"))
steps = table("resolution_steps", key(), ref("agent_id", "agents.id"), ref("actor_id", "users.id"),
              Column("incident_id", String(64), nullable=False), Column("stage", String(16), nullable=False),
              Column("event_id", String(64), nullable=False), Column("outcome", String(4), nullable=False),
              utc("created_at", default=True), UniqueConstraint("agent_id", "incident_id", "event_id"))
approvals = table("approval_observations", ref("agent_id", "agents.id", primary=True), key(),
                  Column("session_id", String(64), nullable=False), Column("tool_call_id", String(64)),
                  utc("observed_at"))
audits = table("audit_logs", key(), ref("workspace_id", "workspaces.id"),
               Column("actor_id", String(64), nullable=False), Column("action", String(40), nullable=False),
               Column("subject_id", String(64), nullable=False), utc("created_at", default=True))
stream = table("stream", ref("workspace_id", "workspaces.id", primary=True),
               Column("cursor", BigInteger, primary_key=True), Column("kind", String(32), nullable=False),
               Column("payload", JSONB, nullable=False), utc("created_at", default=True))

for source, column, target, name in (
    (tools, "session_id", "sessions", "fk_tool_session"),
    (incidents, "session_id", "sessions", "fk_incident_session"),
    (incidents, "event_id", "events", "fk_incident_event"),
    (steps, "incident_id", "incidents", "fk_step_incident"),
    (steps, "event_id", "events", "fk_step_event"),
    (approvals, "id", "events", "fk_approval_event"),
):
    source.append_constraint(ForeignKeyConstraint(["agent_id", column], [target + ".agent_id", target + ".id"],
                                                  name=name))

Index("ix_workspaces_org", workspaces.c.organization_id)
Index("ix_agents_workspace", agents.c.workspace_id, agents.c.id)
Index("ix_sessions_recent", sessions.c.agent_id, sessions.c.first_seen)
Index("ix_tool_session", tools.c.agent_id, tools.c.session_id)
Index("ix_events_agent_sequence", events.c.agent_id, events.c.sequence)
Index("ix_events_agent_published", events.c.agent_id, events.c.published_sequence)
Index("ix_events_session", events.c.agent_id, events.c.session_id)
Index("ix_events_tool", events.c.agent_id, events.c.tool_call_id)
Index("ix_events_time", events.c.received_at, events.c.occurred_at)
Index("ix_incident_status_severity", incidents.c.agent_id, incidents.c.status, incidents.c.severity)
Index("ix_policies_workspace_version", policies.c.workspace_id, policies.c.current_version)
Index("ix_audit_workspace_created", audits.c.workspace_id, audits.c.created_at)
Index("ix_stream_retention", stream.c.created_at)


def ssl_context(mode, root_cert=None):
    """Build an asyncpg SSL setting honoring libpq disable/require/verify-ca/verify-full semantics."""
    if mode == "disable":
        return False
    if mode == "require" and not root_cert:
        ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
        ctx.check_hostname = False
        ctx.verify_mode = ssl.CERT_NONE
        return ctx
    ctx = ssl.create_default_context(cafile=root_cert)
    if mode in {"require", "verify-ca"}:
        ctx.check_hostname = False
    return ctx


def engine_for(dsn, pool=5, overflow=5, *, migration=False):
    url = make_url(dsn)
    if url.drivername not in {"postgres", "postgresql", "postgresql+asyncpg"} or not url.host:
        raise ValueError("Expected a PostgreSQL URL")
    url = url.set(drivername="postgresql+asyncpg")
    mode = url.query.get("sslmode", "verify-full")
    if mode == "disable" and url.host not in {"127.0.0.1", "::1", "localhost"}:
        raise ValueError("TLS is required for remote PostgreSQL")
    if mode not in {"disable", "require", "verify-ca", "verify-full"}:
        raise ValueError("Unsupported PostgreSQL TLS mode")
    root_cert = url.query.get("sslrootcert")
    if root_cert is not None and mode == "disable":
        raise ValueError("sslrootcert cannot be combined with sslmode=disable")
    url = url.difference_update_query(["sslmode", "sslrootcert", "channel_binding"])
    if url.query:
        raise ValueError("Unsupported PostgreSQL URL options")
    pooled = "-pooler." in url.host or url.port == 6543
    if pooled and migration:
        raise ValueError("Migrations require a direct or session-mode PostgreSQL endpoint")
    options = {"ssl": ssl_context(mode, root_cert), "timeout": 20}
    if pooled:
        options.update(statement_cache_size=0, prepared_statement_cache_size=0)
    pooling = {"poolclass": NullPool} if (migration or pooled) else {
        "pool_size": pool, "max_overflow": overflow, "pool_pre_ping": True,
    }
    return create_async_engine(url, connect_args=options, hide_parameters=True, **pooling)
