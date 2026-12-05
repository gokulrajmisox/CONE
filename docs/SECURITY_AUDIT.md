# Phase 2C defensive security review

The review covered the browser gateway and cookie scope, request limits, database authorization and tenant filters, SSE, local policy activation, SQLite and backend telemetry, logging, and pinned dependencies. There was no independent reviewer or production environment assessment.

| Finding or control | Disposition |
| --- | --- |
| Activated configuration could replace baseline deny rules | Fixed. The installed baseline evaluates independently before an activated configuration may permit an action. Regression tests cover protected writes and budget limits. |
| Wildcard match cost | Removed dynamically built wildcard regular expressions. Anchored literal substring matching preserves the supported matching semantics. |
| Dashboard auth and workspace boundaries | Protected routes and allowlisted gateway paths retain FastAPI tenant checks. The browser and database suites exercise invalid credentials, viewer mutations, scoped access and authenticated replay. |
| Policy activation | Existing SHA-256 approval and TypeScript validation are retained. The activated policy is atomically replaced only after validation. A failed retrieval leaves the prior file intact. |
| Availability and privacy | Request body limits, sanitized errors, bounded streams and explicit event fields remain in place. Credentials are excluded from demo output and fixture screenshots. |

The managed Codex Security scan of baseline `0b12db8` completed as `adda8ef3-de25-4f87-bc2d-8f80e88751a0`. The npm runtime frontend audit, npm plugin audit, and pip-audit of the pinned backend dependencies returned no known vulnerabilities. Advisory scans cover published records available when queried. The Codex hook process can fail open, and session coverage depends on harness paths and trusted configuration. This is a local review, with no production security certification.
