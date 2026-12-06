# Project progress

## Final-day Windows onboarding

- Added a single local connection command for existing installations. It checks Codex, isolated hook trust and server readiness, then binds the credential to the selected installation via an authenticated heartbeat before saving it with Windows user-bound encryption.
- Added disposable setup fixtures for the protected-file and average-debug scenarios. The native launcher can resolve the prepared installation's slot in a separate terminal without a credential.

## Phase 2D

- Verified that Agent Lab restores the same persisted installation after refresh, navigation, workspace switch, backend restart and uploader reconnect. See the [persistence report](../AGENT_CONNECTION_PERSISTENCE.md).

- Fixed Connect Agent to enroll through the existing administrator-only API and select the installation. Verified actual uploader heartbeat and native task telemetry through the refreshed [connection workflow](../AGENT_CONNECTION_REPORT.md).

- Added local-review task preparation, installation-scoped session correlation, and the Agent Lab evidence view. Migration 0004 passed schema validation. See the [Agent Lab guide](../AGENT_LAB_USER_GUIDE.md).
- Verified actual native allow and deny outcomes through the browser and confirmed the shared Orbit counts. See the [Agent Lab test report](../AGENT_LAB_TEST_REPORT.md) for measured results and remaining checks.

## Phase 2C

- Added Windows application startup, local demo and deployment configuration. Native canaries verified protected reads and writes, repeated calls, an unauthorized MCP invocation, and a synchronized session budget.
- Passed 16 backend, 27 plugin, two frontend unit and one production browser integration test. Real remediation produced six evidence-backed backend resolution stages. The paired 50-agent run measured 356.3 ms p95 on the previous commit and 363.4 ms on the current code, with zero ingestion errors in both runs.
- Integration evidence and outstanding release gates are in the [Phase 2C report](DAY_2_INTEGRATION_REPORT.md).

## Phase 2B

- Implemented the authenticated Next.js command center and governance views against the existing FastAPI contracts.
- Retained the approved orbital design, accessible fallback, and distinct native coverage and connection states. See the [Phase 2B report](DAY_2_FRONTEND_REPORT.md).
- Verified production browser ingestion from fresh native canary outboxes, reconnect and stale behavior, policy acknowledgment, incident evidence, and responsive fallback. Captured five local screenshots with no credentials.

## Phase 2A.1

- Profiled the 50-agent workload and found workspace publication contention and connection acquisition were the main sources of tail latency.
- Moved event writes and projections ahead of the workspace lock, combined cursor and SSE writes, and warmed the bounded direct connection pool. Commit durability stayed enabled.
- Repeated the native Windows MXC gate. The ordinary patch changed its fixture, the protected hash remained unchanged, and the sandbox-only control wrote the same protected basename.
- The profiled optimized run met the local 200 ms p95 ingestion target. See the [performance report](../PERFORMANCE_REPORT.md) for the comparison, cloud limits, and regression coverage.

## 2026-12-03

- Phase 2A added the async FastAPI backend and a separate SQLite uploader. PostgreSQL migrations were verified on a disposable 17.10.0 instance on loopback.
- Fresh native MXC canary outboxes produced 11 committed backend events, one linked incident, and one observed execution. The outage check retained the outboxes for retry. Authenticated SSE and REST exposed the committed records.
- The local 50-agent run missed the ingestion latency target. Neon and Docker deployment verification remain open. See the [Phase 2A report](DAY_2_BACKEND_REPORT.md).

## 2026-12-02

- Confirmed the isolated Codex login and reproduced the native read-only patch rejection after AgentGuard allowed the call.
- Verified that explicit MXC with the fixture working root and `:workspace` permissions enables the native gate. The ordinary edit ran, the protected file's hash stayed unchanged after AgentGuard denied the edit, and the same synthetic target changed in the sandbox-only control.
- Implemented the local policy engine, session counters, versioned telemetry, and incident workflow foundation. The production plugin produced an incident and model token usage during native verification. See the [Day 1 report](DAY_1_REPORT.md).
- Passed 26 automated tests, TypeScript checks and build, and the isolated native crash test. The crash test demonstrated fail-open behavior for an otherwise allowed patch.

## 2026-12-01

- Phase 00 reviewed. Installed tooling and documented Codex contracts are captured in [Technical preflight](../TECHNICAL_PREFLIGHT.md).
- Phase 01 knowledge base and repository instructions are complete. The dashboard reference is present at `references/dashboard-reference.webp`.
- Preflight and knowledge base completed. The initial canary checkpoint is `27e0718`.

## Active blockers and gates

| Item | Effect |
| --- | --- |
| Docker Desktop Linux engine endpoint unavailable in preflight | Local container-based services remain blocked until the engine is available or a database alternative is approved. |
| Neon credentials absent | The local PostgreSQL test instance verified schema and ingestion. Neon-specific connectivity remains unverified. |
| Native approval and unhooked paths | Live native privilege approval, hosted tools and interactive continuations remain outside verified pre-execution coverage. |
| External deployment pending | Docker Linux engine, authorized Neon connectivity and GitHub authentication remain pending. |
