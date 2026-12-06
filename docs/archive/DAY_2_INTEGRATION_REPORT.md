# Phase 2C integration report

Verified on Windows with Codex 0.172.0, native MXC sandboxing and disposable loopback PostgreSQL 17.10.0. The integration processes redacted events from real Codex runs. Cloud readiness and expanded native coverage remain open.

| Task | Result and evidence |
| --- | --- |
| T01 Windows startup | PowerShell checks PostgreSQL, migrates, starts loopback services, reports status and stops owned services. Both app endpoints returned HTTP 200. The owned uploader sent a verified heartbeat and shutdown released both listeners. The PowerShell demo ran native allow, deny and sandbox control cases. See the [demo guide](../DEMO_GUIDE.md). |
| T02 Product workflow | Native outboxes produced 11 committed records, one incident and one observed execution. The production browser verified sign-in, workspace selection, session detail, incident inspection, policy authoring and acknowledgment, backend restart, stale-state display, mobile fallback and sign-out. |
| T03 Orbital dashboard | Preserved the approved light orbital design. Reduced mesh and material rendering work, capped pixel density and paused offscreen rendering. See [frontend performance](../FRONTEND_PERFORMANCE.md). |
| T04 Native enforcement | The allowed edit and sandbox-only control changed the fixture. The AgentGuard-denied fixture retained its SHA-256. Safe PowerShell ran, protected read and write were blocked, the fourth repeated call was denied, and the intercepted stdio MCP tool never wrote its marker. See [coverage](../ENFORCEMENT_COVERAGE.md). |
| T05 Incident resolution | Real Codex received a native denial, made a permitted edit, verified it with a native command, and wrote the test artifact. The original protected file retained SHA-256 `22b784046459eb891928885bcdf9f71f9089a33179f4797e4d5c04ffc48ea173`. The backend accepted six ordered evidence entries and persisted the resolution. |
| T06 Policy delivery | An authorized assignment was validated and SHA-approved, and the uploader persisted the applied acknowledgment. A subsequent native session allowed two calls and denied the third under `phase2c-budget`. Tests cover invalid and cross-tenant requests, stale acknowledgments and offline retention. The installed baseline continues to guard protected actions. |
| T07 Security | The managed defensive scan found a baseline policy replacement risk. Fixed and covered by regression. Frontend runtime, plugin and pinned backend advisory scans found zero known vulnerabilities. See the [security audit](../SECURITY_AUDIT.md). |
| T08 Recovery | Browser stale-state display and SSE reconnection passed. Stopping the disposable database produced HTTP 200 liveness and HTTP 503 readiness. After PostgreSQL restarted, a separate HTTP probe confirmed readiness returned to 200. A fresh isolated Codex run confirmed that a crashing hook can allow the sandbox-authorized patch to run. |
| T09 Verification | 16 backend tests, 27 plugin tests, two frontend unit tests and one production Playwright integration test passed. Ruff, Alembic schema verification, ESLint, frontend type check and the production build passed. Browser reruns exposed a snapshot refresh race, insufficient restart probe time, an incomplete canary fixture selection, and transient mobile chart overflow. |
| T10 Release preparation | Added Compose, placeholder configuration, health checks and CI verification. GitHub credential lookup failed in the noninteractive shell. No cloud deployment ran. See [deployment readiness](../DEPLOYMENT_READINESS.md). |

## Backend performance

The unchanged 50-agent workload sent 250 events in batches of five at concurrency 10. It reported zero ingestion errors and zero duplicates in the retry probe.

| Metric | Phase 2C full-suite sample | Phase 2C standalone sample |
| --- | ---: | ---: |
| Ingestion p50 / p95 / p99 | 329.5 / 455.1 / 462.6 ms | 295.9 / 402.2 / 427.2 ms |
| Throughput | 138.4 events/s, 27.7 requests/s | 160.5 events/s, 32.1 requests/s |
| Connection acquisition p95 | 229.1 ms | 93.0 ms |
| SQL time p95 | 303.5 ms | 262.6 ms |
| Publication p95 | 163.6 ms | 106.0 ms |
| Connections checked out p95 | 10 | 10 |
| Python CPU / working set | 1.828 s / 124.7 MiB | 1.609 s / 105.4 MiB |
| SSE acknowledgment to arrival p95 | 258.5 ms | 247.0 ms |

A separate run during concurrent browser and build activity measured 504.4 ms ingestion p95. A same-host replay using the previous commit `0b12db8` measured 299.0 / 356.3 / 407.1 ms ingestion p50 / p95 / p99. The immediate current-code replay measured 288.0 / 363.4 / 411.1 ms, 166.8 events/s, and 242.8 ms SSE p95. Both had zero request errors and zero duplicate retries. The 2.0% p95 difference in that pair has no established cause. Both versions missed the 200 ms target on this host during this phase, while Phase 2A.1 previously recorded 163.2 ms. The integration changes leave the ingestion transaction intact. Pool acquisition, SQL time and publication remain areas to investigate.

## Release gates

Compose configuration validation passed. Docker Desktop's Linux engine pipe was unavailable. No authorized Neon connection was configured for this run. A live native privilege approval and hardware-accelerated browser measurement remain unverified. Hosted tools, interactive continuations and hook-process fail-open behavior retain the limitations in the coverage matrix.
