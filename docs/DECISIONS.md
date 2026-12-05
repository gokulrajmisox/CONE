# Decisions

| Status | Decision or question |
| --- | --- |
| Confirmed requirement | AgentGuard governs supported actions locally, records redacted real events, and keeps the original coding agent responsible for authorized implementation. |
| Confirmed requirement | Immediate security enforcement precedes incident resolution. Successful verification evidence is required for closure. |
| Approved design | Preserve the colorful, light-themed orbital dashboard and its reference image. |
| Proposed workflow | Use the documented six-step incident resolution sequence. |
| Verified Day 1 | Codex CLI 0.172.0 and native Windows MXC passed the patch canary with the `:workspace` profile. Shell and MCP remain outside the live verification claim. |
| Implemented Day 1 | Node.js TypeScript hooks use local JSON policies and SQLite for concurrency-safe counters, deduplication, redacted telemetry, and incidents. Explicit deny beats allow. Priority and then rule ID break ties among decisions of the same kind. |
| Open | Choose trusted plugin packaging for the MVP, the target sandbox profile, managed deployment requirements, and the supported tool matrix. |
| Open | Set policy precedence, treatment of ambiguous commands and paths, repetition thresholds, counting scope, and reset rules. |
| Open | Select the telemetry source for native duration and tokens, event schema and retention, redaction allowlist, and SSE reconnect semantics. |
| Open | Confirm PostgreSQL hosting, including Neon suitability, Docker availability, authentication, and deployment choices. |
