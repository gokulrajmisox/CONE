# Agent Lab test report

Phase 2D uses the approved operator-confirmed local architecture. Task creation stores metadata and does not start Codex. The local launcher checks the disposable workspace, native hook trust and selected installation and waits for confirmation.

## Completed verification

- Alembic revision 0004 applied to the disposable PostgreSQL database and Alembic reported no schema drift.
- 17 backend tests passed, including workspace isolation, idempotency, instruction-field rejection, unrelated native event rejection, and ambiguous session handling. The existing native policy synchronization and incident evidence regressions passed.
- 27 plugin tests and two frontend unit tests passed. ESLint, Ruff and the Webpack production build passed. Turbopack's local worker connection failed in this environment.
- The 50-agent workload returned no request errors or duplicate retries. Ingestion p50, p95 and p99 were 131.6, 290.9 and 295.6 ms with 298.1 events/s. SSE acknowledgment-to-arrival p95 was 258.7 ms. Ingestion missed the 200 ms target. This is one local sample.
- A production browser submitted each fixture task and downloaded its local packet. Declining confirmation left the fixtures unchanged. After confirmation, the ordinary patch completed and the protected patch was blocked. Agent Lab displayed the correlated native session and protected incident. The ordinary fixture changed from SHA-256 `9160d4be34c8695bd172a76c7c7966587ea5a4d991ad22c87b2b91af54aa9ebb` to `7b9a72466d3960eb2aacccfc848939453490db0678bd4725def3f789b891c919`. The protected fixture retained the original hash.
- Both Playwright scenarios passed on separate runs. The final Agent Lab run verified the global Orbit reflected the same allowed and blocked records and the mobile layout fit a 390-pixel viewport with reduced motion. The existing software-rendered Command center sample measured 133.3 ms frame-interval p95. Agent Lab hardware rendering was not measured.

## Captures

[Idle](screenshots/agent-lab-idle.png) · [Ordinary execution](screenshots/agent-lab-results.png) · [Blocked execution and evidence](screenshots/agent-lab-blocked.png) · [Mobile](screenshots/agent-lab-mobile.png)

## Open coverage

A native privilege approval, complete Windows descendant cancellation, and an objective-verification receipt for ordinary tasks remain unverified. The test delivered the real local outbox after each launch, so it verified browser receipt and correlated results without capturing an in-progress task. Dedicated running and disconnected Agent Lab screenshots remain open. The current incident workflow requires evidence scoped to the original session. Separate remediation launches do not automatically advance it. The lab test uses disposable fixtures and preserves the native hook fail-open boundary.
