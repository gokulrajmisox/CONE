# Frontend test report

Use the [Phase 2B report](archive/DAY_2_FRONTEND_REPORT.md) for final results and screenshots. The checked-in Playwright test uses the production Next.js build, a loopback FastAPI service, an explicitly authorized disposable PostgreSQL database, and fresh native MXC canary outboxes. The test clones local SQLite evidence before uploading and checks the protected file hash evidence. Synthetic enrollment and policy records belong exclusively to the disposable tenant.

The test exits with a skip when the explicit database and native fixture variables are absent. Unit tests cover fragmented SSE frames, keepalives, invalid frames, and exact ordering for larger cursor values.

The final local run passed the Playwright scenario in 49.8 seconds. The initial test found a navigation remount could discard the cached snapshot immediately before an outage. Moving authenticated state to the persistent layout preserved the snapshot and stream cursor. The final run exercised that exact transition and captured the disconnected state.
