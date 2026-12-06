# Final-day delivery

Repeated onboarding required re-entering a one-time credential through the terminal. The copied setup now invokes a reusable Windows connector. It verifies Codex authentication, isolated plugin trust and a matching authenticated heartbeat, then stores the credential using Windows user-bound encryption. Reconnecting uses the existing installation ID. Lost credentials still require administrator recovery.

The production browser suite passed both scenarios. It exercised workspace switching, refresh, backend restart, uploader reconnect, native ordinary and protected patches, incident evidence and the shared Orbit. The allowed fixture hash changed. The protected fixture retained SHA-256 `9160d4be34c8695bd172a76c7c7966587ea5a4d991ad22c87b2b91af54aa9ebb`. A separate connector smoke test verified reuse of a Windows-encrypted disposable credential and an authenticated heartbeat with one persisted installation.

The frontend production build, ESLint, two frontend unit tests, 27 plugin tests and Alembic schema check passed. The full backend run initially exposed a test that could straddle the rate limiter's minute boundary. The test now checks the threshold within a fixed time bucket.

The new calculator, average-debug and standalone remediation prompts were not run individually. Protected verification used the existing baseline canary protection. Animation changes were deferred. GitHub's authentication check failed and Neon, Docker engine and external deployment were not verified in this run.

[Ordinary edit](../screenshots/final-day-results.png) · [Protected denial](../screenshots/final-day-blocked.png) · [Reconnect](../screenshots/final-day-reconnect.png)
