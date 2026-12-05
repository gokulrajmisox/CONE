# Development phases

The three-day deadline favors one verified harness, a small set of protected actions, and one end-to-end incident. Phase numbers describe proposed work. Obtain approval before starting each phase.

| Phase | Goal | Exit evidence |
| --- | --- | --- |
| 00 | Read-only technical preflight | Installed versions, documented limits, and environment blockers |
| 01 | Project knowledge base | Requested files, recorded decisions and blockers, reproducible test definitions |
| 02 | Windows live enforcement verification | On Codex CLI 0.172.0, observe a trusted hook allow a harmless action and deny a harmless sentinel action before its side effect. Capture tool coverage, trust, approvals, failure behavior, and available telemetry fields. |
| 03 | MVP implementation | Approved stack and scope, local policies, redacted authenticated event ingestion, orbital dashboard and incident workflow |
| 04 | End-to-end verification | Reproducible acceptance results, evidence of real activity and incident closure, and documented coverage gaps |

Proposed schedule puts Phase 02 on day one, the approved Phase 03 build on days one and two, and Phase 04 on day three. A failed enforcement gate requires a scope or harness decision before implementation proceeds. Docker availability affects container-dependent work. Local hook verification can use disposable fixtures independently.
