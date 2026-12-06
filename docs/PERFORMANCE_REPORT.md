# Phase 2A performance

## Phase 2A.1 comparison

The re-profiled baseline and optimized run used the same loopback PostgreSQL 17.10.0 fixture, one Uvicorn worker, 50 agents, 10 client threads, and one five-event batch per agent in the same workspace. All 50 requests were counted in each run. The older unprofiled checkpoint measured 763.0 ms ingestion p95. Use the re-profiled run for the direct stage comparison.

| Metric | Re-profiled baseline | Optimized |
| --- | ---: | ---: |
| Ingestion p50 / p95 / p99 | 198.6 / 453.3 / 504.4 ms | 114.3 / 163.2 / 179.8 ms |
| Events per second | 246.2 | 404.7 |
| Requests per second | 49.2 | 80.9 |
| Request errors | 0 / 50 | 0 / 50 |
| Peak checked-out connections sampled at acquisition | 10 | 10 |
| Python process CPU during burst | 0.984 s | 0.625 s |
| Python process RSS after burst | Unmeasured | 108.4 MiB |
| Native database process CPU and RSS | Unmeasured | Unmeasured |
| SSE acknowledgment-to-arrival p95 | 264.6 ms | 262.0 ms |
| Full burst plus consumption of all 250 SSE notices | 1.210 s | 0.638 s |
| New records for identical persisted retries | 0 in regression | 0 in regression and 20 profiled retries |

The optimized p95 fell by 64% from the re-profiled baseline. Startup to Uvicorn readiness, including warming the pool, was 0.575 s in the optimized run. CPU includes the Python HTTP client and server in the same process. The working set is a sample, not a peak.

The full-suite rerun measured 75.1 / 114.0 / 124.7 ms ingestion p50 / p95 / p99, 596.7 events/s and 119.3 requests/s, with 0 errors in 50 requests. It measured 262.9 ms SSE acknowledgment-to-arrival p95, a 0.438 s full burst and drain, 10 peak sampled checkouts, 0.500 s Python CPU, and 132.5 MiB Python working set. The latter includes the preceding regression tests in the same process. Both optimized runs met the 200 ms target. The difference between the runs illustrates local scheduling and warm-state variability.

### Stage measurements

Values are p50 / p95 / p99 in milliseconds. SQL timing includes round trips and lock wait. Authentication excludes pool checkout, which includes connection setup or pre-ping. Response serialization includes framework processing from the endpoint return to response start. Spans overlap and percentiles cannot be added. Validation measures the Pydantic batch and event models.

| Stage | Baseline | Optimized |
| --- | ---: | ---: |
| Request validation | 0.075 / 0.146 / 0.171 | 0.082 / 0.134 / 0.160 |
| Authentication | 2.807 / 84.051 / 88.324 | 17.029 / 23.207 / 27.482 |
| Pool acquisition | 3.859 / 256.742 / 256.965 | 25.323 / 35.607 / 37.395 |
| SQL statements combined | 129.376 / 308.428 / 340.298 | 56.391 / 109.853 / 143.534 |
| Workspace lock before data writes | 64.173 / 302.124 / 333.334 | Removed |
| Credential recheck | 1.936 / 4.031 / 5.492 | Included in locking authentication |
| Event insertion | 3.475 / 9.271 / 17.037 | 10.905 / 21.853 / 23.678 |
| Dedup branch, unique workload | 0.003 / 0.006 / 0.015 | 0.003 / 0.008 / 0.012 |
| Session projection | 1.891 / 5.107 / 8.568 | 10.154 / 19.349 / 24.728 |
| PostgreSQL commit | 0.985 / 4.411 / 6.174 | 8.552 / 12.633 / 13.197 |
| SSE and cursor publication | 2.773 / 5.836 / 6.428 | 21.601 / 60.410 / 96.538 |
| Response serialization | 0.198 / 0.291 / 0.407 | 0.205 / 0.364 / 1.177 |

The baseline acquired the workspace lock before writing events. The optimized transaction does independent writes first, then takes that lock for cursor assignment and outbox insertion in one SQL statement. The later publish span includes contention previously measured separately. Exact-credential locking serializes competing uploads using the same installation and coordinates with revocation. New direct connections are retained in a 10-connection pool and warmed at startup by default. Pool size, overflow, and warming are configurable. A normal five-event batch went from seven measured SQL statements to four, excluding commit and pool checkout.

The 50-agent workload has no denied events. In separate optimized 20-sample serial cases, incident creation measured 1.419 / 4.483 / 4.575 ms. Persisted retry deduplication measured 1.014 / 2.230 / 2.884 ms. Neither comparison has a profiled baseline.

PostgreSQL `EXPLAIN ANALYZE` used the credential primary key and agent primary key for authentication, and the unique agent/event key for deduplication. The inspected event-page query used an agent-prefix bitmap scan plus a sort on the small fixture. The migration adds an agent/publication cursor index for longer ranges. PostgreSQL reported `synchronous_commit = on`. The acknowledgment still follows commit.

### Regression and deployment

The commit-order regression stalls a transaction after insertion, commits a later insertion first, then verifies both REST pagination and SSE replay. Native allow, deny, and same-target sandbox-control operations were repeated. The protected canary hash was unchanged. The native outbox recovery test again delivered 11 rows and one incident to PostgreSQL. All 13 backend and 26 Day 1 tests passed. Ruff passed, and Alembic `0003` applied without schema drift.

No Neon connection was configured in the environment or repository `.env`. Neon TLS, runtime latency, and remote pooling remain unmeasured. Docker's active engine pipe was unavailable, so no image was downloaded or built. Same-workspace publication remains serialized, and SSE still polls the durable outbox. The measured latency applies to the specified loopback workload.

## Original Phase 2A baseline

Tests ran on Windows with Python 3.14.3, Node 24, a single Uvicorn worker, and disposable PostgreSQL 17.10.0 on loopback. The database was local with no remote region configured. For ingestion the workload enrolled 50 agents, then concurrently submitted one five-event batch per agent with 10 client workers in a single workspace. The tail latency includes contention on the workspace transaction lock, which preserves replay order.

| Measurement | Observed |
| --- | --- |
| Local policy p95 | 0.846 ms over 1,000 warmed patch evaluations. This measures policy evaluation inside one Node process. |
| Batch ingestion p95 | 763.0 ms. The 200 ms target was missed. |
| Ingestion throughput | 152.3 events/s across the 250-event burst. All committed SSE notices were drained 1.778 s after the burst started. |
| SSE acknowledgment-to-arrival p95 | 253.3 ms across 20 serial samples. |
| Duplicate logical records | Zero in the eight-way concurrent retry case. |
| Local policy network calls | Zero by design. The separate process handles network activity. |

The workload excludes Neon RTT, TLS overhead, and cloud cold starts. The local throughput and SSE measurements are summarized in the [Phase 2A report](archive/DAY_2_BACKEND_REPORT.md). SSE timing from HTTP acknowledgment to receipt is a proxy for committed delivery. It is not a direct database commit timestamp.

Reproduce by migrating a disposable PostgreSQL database, setting `FLOWGRID_TEST_DATABASE=1` and `FLOWGRID_PERFORMANCE=1`, then running `python -m pytest -q -s -k fifty_agent` from `backend/`. Thin loops, workspace contention, and sustained retention behavior remain performance work before distributed deployment.
