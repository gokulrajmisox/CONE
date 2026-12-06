# Day 2 Phase B frontend report

The dashboard implements the approved light orbital concept with original Flowgrid branding, a layered shield core, six interactive metric spheres, glass notifications, an inspector, and real execution analytics. It uses the existing PostgreSQL/FastAPI backend without protocol or plugin changes.

| Module | Implementation |
| --- | --- |
| Workspace | Dashboard sign-in, workspace selection, separate backend and database health, logout, stale snapshots |
| Orbit | Lazy WebGL scene, native accessible controls, reduced motion, fallback, bounded live telemetry particles |
| Governance | Agent details, paged execution history, policy changes and version history, approval observations |
| Incidents | Scoped evidence, six-step workflow, accepted test evidence and recorded failures |
| Analytics | Persisted totals, severity, tool categories, connection health, and available token and latency measurements |

The [README startup instructions](../../README.md) and [API integration notes](../FRONTEND_API_INTEGRATION.md) describe the environment and Phase 2C handoff. The approved design reference remains unchanged. No external deployment was performed.

## Verification

Production Next.js build and TypeScript check passed. ESLint, two frontend SSE unit tests, one production Playwright integration scenario, 13 backend tests, and 26 Day 1 plugin tests passed. Ruff and Alembic drift checks passed.

The Playwright scenario authenticated against the real backend, registered a disposable test agent, and uploaded outboxes from fresh native MXC allows and denials while the browser subscribed. An ordinary file changed from `9160d4be…9ebb` to `7b9a7246…c919`. The protected file retained `9160d4be…9ebb`. The browser rendered one allowed decision, one blocked decision, the actual execution timeline, and linked incident evidence. Verification also covered policy creation, assignment and a rejected acknowledgment, backend shutdown with stale data, reconnection without duplicate visible decisions, rejected credentials and viewer mutations, and a 390 px mobile viewport with reduced motion and WebGL disabled.

The desktop Edge run measured 117 ms navigation DOM interactive, 612,755 encoded bytes across observed Next.js JavaScript resources, and 100 ms p95 over 30 requestAnimationFrame intervals. The browser used headless SwiftShader and rendered one WebGL canvas. These measurements describe the local test run. Hardware frame rate and mobile GPU performance remain unverified.

## Screenshots

- [Desktop command center](../screenshots/command-center.png)
- [Mobile command center without WebGL](../screenshots/mobile.png)
- [Incident evidence and six-stage workflow](../screenshots/incident.png)
- [Policy management and rejected acknowledgment](../screenshots/policies.png)
- [Backend disconnected with preserved stale data](../screenshots/disconnected.png)

## Remaining constraints

Time-window analytics and server-side filters for most collections are unavailable in the backend contract. The browser exercised a rejected policy acknowledgment. Applied-policy activation remains subject to operator approval and is covered by backend tests. Native coverage remains limited to verified patch enforcement. Neon and Docker remain unverified, and GitHub sign-in is required to publish local commits. The verified frontend and backend contracts are ready for local Phase 2C integration.

Frontend implementation commit `689fd12` follows the verified backend checkpoint `d159ae1`.
