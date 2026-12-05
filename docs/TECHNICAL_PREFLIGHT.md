# Technical preflight

Phase 00 was a read-only inspection of `D:\Flowgrid-AgentGuard` on 2026-12-01. The table records that baseline.

| Check | Verified result |
| --- | --- |
| Repository | Git on unborn `main`. No commits, staged or untracked files, or configured remote at preflight. Empty directories were `backend`, `deployment`, `docs`, `frontend`, `plugin`, `policies`, `references`, and `tests`. |
| Runtime | Windows. Node.js 24.19.0, npm 11.17.0, Python 3.14.3. |
| Tooling | Git 2.44.0.windows.1, VS Code 1.148.0 x64, Codex CLI 0.172.0. |
| Codex | Authenticated through ChatGPT. `openaiDeveloperDocs` was enabled and responded. `hooks` and `plugins` were stable and enabled. `codex exec --json` and `codex app-server` were exposed. |
| Docker | Client 29.9.2 installed. Active `desktop-linux` engine endpoint failed because its named pipe was absent. |
| PostgreSQL | Neither `psql` nor `postgres` resolved on PATH. |
| Storage | C: approximately 5.28 GiB free. D: approximately 81.97 GiB free. |

## Hooks and permissions

The 0.172.0 source lists 14 events. Session and turn events include `SessionStart`, `SessionEnd`, `UserPromptSubmit`, `Stop`, and `Interrupt`. Tool events include `PreToolUse`, `PermissionRequest`, and `PostToolUse`. Other events include `PreModelRequest`, `PostModelRequest`, `PreCompact`, `PostCompact`, `SubagentStart`, and `SubagentStop`. [Versioned event list](https://github.com/openai/codex/blob/rust-v0.172.0/codex-rs/hooks/src/lib.rs)

Synchronous `PreToolUse` can deny supported shell, unified exec, `apply_patch`, MCP, and most local function calls. Shell matches `Bash` on Windows as well. JSON denial or exit code 2 with a reason on stderr can block execution. Supported input can also be rewritten. Hosted tools and specialized dispatch paths can bypass these hooks. `write_stdin` can interact with an existing unified-exec session without a fresh pre-hook. A poll can deliver the original post-hook at completion. Hook errors, timeouts, and malformed responses can fail open. [Hook coverage](https://developers.openai.com/codex/hooks#tool-coverage) · [Tagged blocking implementation](https://github.com/openai/codex/blob/rust-v0.172.0/codex-rs/hooks/src/events/pre_tool_use.rs)

`PermissionRequest` applies on supported native approval paths only. A matching deny wins, an allow can satisfy the pending prompt, and no decision leaves native handling in place. The pre-tool event has no supported ask decision. The native sandbox remains the filesystem, network, and execution restriction layer. Post-tool hooks can inspect results after side effects occur. [Hook behavior](https://developers.openai.com/codex/hooks#permissionrequest) · [Native sandbox and approvals](https://developers.openai.com/codex/config-advanced#approval-policies-and-sandbox-modes)

Standalone hooks can come from user, trusted project, or system configuration. Enabled plugins can use `hooks/hooks.json` or the manifest hook declaration. New or changed non-managed definitions require review and trust through `/hooks`. Use `commandWindows` for Windows-specific command overrides. Administrators can require hooks through `requirements.toml` and pin `features.hooks = true`. Managed-only policy excludes plugin-bundled hooks. [Configuration, trust, and management](https://developers.openai.com/codex/hooks) · [Plugin packaging](https://developers.openai.com/codex/plugins/build)

## Telemetry surfaces

| Surface | Verified contract |
| --- | --- |
| Hooks | Session events, correlated tool arguments and responses, local decisions, and optional token usage per model attempt via `PostModelRequest`. No dedicated execution duration in standard tool-hook payloads. [Hook docs](https://developers.openai.com/codex/hooks) |
| Exec JSONL | Thread start, turn start/completion/failure, and item updates. Commands expose output and exit status. MCP items expose results or errors. Turn completion has token usage, and command and MCP items lack a dedicated duration field in 0.172.0. [Versioned JSONL schema](https://github.com/openai/codex/blob/rust-v0.172.0/codex-rs/exec/src/exec_events.rs) |
| App Server | Integrated clients receive thread, turn, and item events and token usage updates. The tagged schema has nullable `durationMs` for command, MCP, and dynamic tool calls. [Events](https://developers.openai.com/codex/app-server#events) · [Versioned protocol](https://github.com/openai/codex/blob/rust-v0.172.0/codex-rs/app-server-protocol/schema/json/codex_app_server_protocol.v2.schemas.json) |
| OpenTelemetry | Configurable conversation starts, tool decisions, result snippets, timings, and model-stream token counts. Prompt redaction is configurable. Tool arguments and output require separate filtering before AgentGuard export. [Observability configuration](https://developers.openai.com/codex/config-advanced#observability-and-telemetry) |

The local version and feature flags were checked against official documentation and release-tagged source. Live hook enforcement, approvals, timing population, and end-to-end telemetry export on Windows were not exercised during preflight. Codex CLI 0.172.0 remains a proposed target pending live verification.
