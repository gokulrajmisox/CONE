# PostgreSQL schema

Alembic `0001` creates the tables and query indexes. `0002` adds agent-scoped projection and evidence foreign keys. `0003` adds an indexed REST publication cursor and backfills the existing event sequence values. Pause old ingestion workers before applying `0003`, then start the updated service. A downgrade requires a client resnapshot. Timestamps use PostgreSQL timezone-aware columns and are normalized to UTC at ingestion.

| Tables | Ownership and identity |
| --- | --- |
| organizations, workspaces, users, memberships | A workspace belongs to one organization. Membership binds a dashboard user to a workspace and role. |
| agents, agent_credentials | Agent belongs to a workspace. A separate installation secret is stored as a one-way hash with a revocation timestamp. |
| events | Unique agent and event ID. Separate occurrence and receipt timestamps. Publication assigns a REST cursor under the workspace lock. JSONB holds the validated Day 1 event. |
| sessions, tool_calls | Agent-scoped IDs. Session projection handles arrival order. Policy decisions and actual execution use independent columns and timestamps. |
| policies, policy_versions, policy_assignments | Workspace policies, immutable version payloads and digest, and a workspace or agent target assignment. |
| incidents, resolution_steps | Agent-scoped IDs, linked denial and evidence, state, actor, and timestamps. |
| approval_observations, audit_logs | Observed native permission requests and administrative changes. |
| stream | Workspace plus commit-ordered cursor and allowlisted notification. |

Query indexes cover organization lookup, bounded agent and event lists, session history, tool correlation, incident status and severity, policy version, audit history, and retention. Run `python -m app.admin prune-events` from an operator job to prune expired stream rows and unreferenced events. Events linked to incident, resolution, or approval evidence are retained. Idempotency applies for retained events, and a replay of pruned unreferenced records can be reinserted.

Use a direct Neon endpoint for migration and the default application connection. SQLAlchemy pools direct connections with configurable limits. A Neon pooler hostname uses SQLAlchemy `NullPool` with driver caches disabled. Remote connections use certificate and hostname verification, including when a copied URL specifies `sslmode=require`. Neon connectivity and pooler behavior require verification on the authorized instance. [Neon pooling](https://neon.com/docs/connect/connection-pooling) · [SQLAlchemy asyncpg](https://docs.sqlalchemy.org/en/20/dialects/postgresql.html#asyncpg)
