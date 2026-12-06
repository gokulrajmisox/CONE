# Day 2 Phase A backend report

Phase 2A.1 supersedes the original loopback latency result below. Its two optimized workload runs measured 163.2 ms and 114.0 ms ingestion p95, against a re-profiled baseline of 453.3 ms p95. All 13 backend tests and 26 Day 1 tests passed, including the live native outbox recovery and the commit-order regression. The [performance report](../PERFORMANCE_REPORT.md) records stage measurements and limits. REST and SSE contracts remain available to the future frontend. Neon and Docker verification remain open.

## Scope and implementation

FastAPI, Pydantic, SQLAlchemy async, asyncpg, Alembic, Uvicorn, HTTPX, Pytest, and Ruff were installed in the repository-local environment under Python 3.14.3. Pinned versions and transitive dependencies are captured in `backend/requirements.lock`. The implementation keeps policy enforcement inside the verified TypeScript plugin. A separate Python uploader owns delivery and operator-approved policy synchronization.

| Workstream | Evidence |
| --- | --- |
| Startup and database | Uvicorn started on loopback. Alembic upgraded the disposable password-authenticated PostgreSQL 17.10.0 instance to `0002`. `alembic check` reported no new operations. |
| Agent connectivity and auth | Enrollment, separate agent credentials, scoped dashboard access, heartbeat and aging, and revocation tested. |
| Event pipeline | Redacted batches, transactional projections, incident creation, duplicate retries, out-of-order processing, rollback and limits tested. |
| Policy management | Immutable configuration versions, workspace or agent assignment, validated local replacement, acknowledgment, and audit history. |
| Incident and approval | Persisted six-step workflow with evidence, bounded failures, actor attribution, and observational approval history. |
| Real-time | Authenticated SSE delivery and replay from committed database rows. Membership and workspace boundaries are checked. |
| Readiness | OpenAPI, local startup and uploader instructions, Dockerfile, and GitHub Actions workflow prepared. |

## Native evidence

Fresh authenticated Codex runs used the existing MXC sandbox and synthetic files. The ordinary edit completed and changed its SHA-256 from `9160d4be34c8695bd172a76c7c7966587ea5a4d991ad22c87b2b91af54aa9ebb` to `7b9a72466d3960eb2aacccfc848939453490db0678bd4725def3f789b891c919`. The protected target retained the original hash after AgentGuard denied the patch. The sandbox-only control successfully changed the same protected basename with hooks disabled.

Both actual native SQLite outboxes were present before delivery. An attempted upload to an unavailable loopback endpoint preserved the queues. A new uploader instance then delivered 11 events through the authenticated batch API to PostgreSQL. The stream returned the committed incident, and REST returned one incident, one blocked decision, and one successful execution. Reopening the uploader found no pending acknowledged events. The separate concurrent identical-retry test inserted one logical event and one incident across eight requests.

## Verification and performance

The 26 Day 1 tests passed before and after the outbox change. Ruff passed and all 12 backend tests passed with the real local database, Uvicorn, the fresh native fixture, and the 50-agent workload. Pytest reported one Starlette TestClient dependency deprecation. Local policy p95 was 0.846 ms. Ingestion p95 was 763.0 ms at 152.3 events/s. SSE acknowledgment-to-arrival p95 was 253.3 ms. See the [performance report](../PERFORMANCE_REPORT.md) for methods and limits.

## Files, startup, and handoff

- `backend/app/` contains the FastAPI application, routes, schemas, SQLAlchemy model, services, administration, and uploader. The migration revisions, pinned dependencies, Docker configuration, and tests are under `backend/`.
- `plugin/hooks/store.ts` prioritizes retention of critical undelivered events and tracks ordinary drops. The plugin decision path continues without a network client.
- `README.md`, CI workflows under `.github/workflows/`, and backend documentation describe setup, checks, and integration. See [startup commands](../../README.md), [endpoint and authentication details](../API_CONTRACT.md), [database setup](../DATABASE_SCHEMA.md), and the [frontend stream contract](../REALTIME_PROTOCOL.md).
- Day 1 baseline `a9e4c35` is preserved. Backend implementation and verification are in `1b7868e`.

## Remaining limitations

Neon credentials were absent, so cloud TLS, remote pooling latency, and Neon migrations remain unverified. Docker's active engine endpoint was unavailable, so the Docker image was not built. No external deployment was performed. The 50-agent ingestion target was missed in the local run, even though local policy latency was below target. The connection limiter is per process, and the verified streaming topology uses one worker.

Day 1 hook trust, fail-open behavior, and hosted or interactive coverage exclusions remain in effect. Live Windows patch enforcement is verified. Shell, MCP, and privilege-approval enforcement remain outside the native verification claim. Frontend implementation has not started.
