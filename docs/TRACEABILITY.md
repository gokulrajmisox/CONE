# Day 1 traceability

Phase 2B coverage is recorded in the [frontend report](archive/DAY_2_FRONTEND_REPORT.md) and [frontend tests](../frontend/tests/dashboard.spec.ts).

| Task | Implementation | Verification evidence |
| --- | --- | --- |
| T01 Knowledge base | [Repository instructions](../AGENTS.md), [requirements](PRODUCT_REQUIREMENTS.md), [report](archive/DAY_1_REPORT.md) | Existing design and specifications preserved. |
| T02 Native integration | [Plugin manifest](../plugin/.codex-plugin/plugin.json), [hook definitions](../plugin/hooks/runtime.json), [Codex adapter](../plugin/hooks/runtime.ts) | Six trusted registrations. Native start, pre-tool, post-tool, end, and model telemetry observed in the live gate. Permission input tested directly. |
| T03 Live enforcement | [Canary runner](../tests/live_canary.py) | Allowed edit, denied protected edit, and same-target native sandbox control. File hashes and correlated IDs in the report. |
| T04 Policies | [Engine](../plugin/hooks/policy.ts), [defaults](../plugin/policy/default.json) | Policy validation, deny precedence, shell grammar, sensitive paths, boundaries, junctions, and tool authorization. |
| T05 Privacy | [Codex adapter](../plugin/hooks/runtime.ts), [store](../plugin/hooks/store.ts) | Synthetic secrets omitted. Strict event field allowlist and hashed identifiers checked directly. |
| T06 Monitoring | [Codex adapter](../plugin/hooks/runtime.ts), [store](../plugin/hooks/store.ts) | Concurrent sessions, equivalent repeats, duplicate handling, budget decision, and observed live model usage. |
| T07 Incidents | [Workflow](../plugin/hooks/incidents.ts), [store](../plugin/hooks/store.ts) | Native denial generated an incident. Direct tests cover ordered, persistent evidence-backed transitions and escalation. |
| T08 Telemetry | [Event schema and writer](../plugin/hooks/store.ts) | Production native events and direct writer failure injection. No external event transmission. |
| T09 Validation | [Direct tests](../tests/production.test.mjs), [baseline contract cases](../tests/canary_contract.test.mjs), [native gate](../tests/live_canary.py) | Test counts, performance, and remaining native gaps in the report. |

## Day 2 Phase A

| Requirement | Implementation and evidence |
| --- | --- |
| Configuration and PostgreSQL | [Database model](../backend/app/database.py), [migration 0001](../backend/migrations/versions/0001_initial.py), [migration 0002](../backend/migrations/versions/0002_relationships.py), and [schema report](DATABASE_SCHEMA.md) |
| Enrollment, sessions, policy, incidents and analytics | [Routes](../backend/app/routes.py), [scoped authentication](../backend/app/main.py), [API contract](API_CONTRACT.md) |
| Redacted idempotent ingestion and offline retry | [Ingestion transaction](../backend/app/services.py), [outbox uploader](../backend/app/uploader.py), and actual native-to-PostgreSQL check |
| Authorized stream and replay | [Runtime stream](../backend/app/routes.py), [realtime protocol](REALTIME_PROTOCOL.md), and authenticated delivery, replay and isolation tests |
| Readiness and performance | [Backend tests](../backend/tests/test_backend.py), [performance report](PERFORMANCE_REPORT.md), [Phase 2A report](archive/DAY_2_BACKEND_REPORT.md) |

## Day 2 Phase C

| Requirement | Implementation and evidence |
| --- | --- |
| Windows lifecycle and delivery | [PowerShell script](../deployment/flowgrid.ps1), [demo guide](DEMO_GUIDE.md), [deployment readiness](DEPLOYMENT_READINESS.md) |
| Browser and orbital performance | [Browser regression](../frontend/tests/dashboard.spec.ts), [SSE refresh](../frontend/lib/live.ts), [performance report](FRONTEND_PERFORMANCE.md) |
| Native enforcement | [Phase 2C canaries](../tests/native_phase2c.py), [enforcement coverage](ENFORCEMENT_COVERAGE.md) |
| Resolution and policy activation | [Backend integration tests](../backend/tests/test_phase2c.py), [policy synchronizer](../backend/app/uploader.py), [baseline policy](../plugin/hooks/runtime.ts) |
| Security, recovery and benchmark | [Security audit](SECURITY_AUDIT.md), [integration report](archive/DAY_2_INTEGRATION_REPORT.md), [backend tests](../backend/tests/test_backend.py) |

## Day 2 Phase D

| Requirement | Implementation and verification |
| --- | --- |
| Local launch and redacted correlation | [Launcher](../tests/agent_lab.py), [native hook](../plugin/hooks/runtime.ts), [task API](../backend/app/lab.py) |
| User workflow and evidence | [Agent Lab view](../frontend/components/agent-lab.tsx), [browser tests](../frontend/tests/dashboard.spec.ts) |
| Workspace isolation | [Backend task test](../backend/tests/test_agent_lab.py), [launcher security](AGENT_RUNNER_SECURITY.md) |
