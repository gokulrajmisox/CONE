# Agent Lab architecture

An authorized dashboard operator prepares task metadata through the existing workspace gateway. The instructions remain in the form and are exported explicitly to a local JSON file. PostgreSQL stores the task ID, mode, selected installation, display title, author and creation time. It stores no instruction or result text.

The local launcher reads one task file, validates the local disposable workspace and selected installation, checks the isolated plugin's fingerprints and trust, and waits for `RUN`. It starts the installed Codex CLI with fixed Windows MXC flags and sends the instructions through stdin. It has no polling or remote instruction retrieval. See the [Codex non-interactive mode documentation](https://developers.openai.com/codex/noninteractive).

The initial native SessionStart carries the task ID. Backend views require a matching installation and a start within 30 minutes of preparation. Conflicting session observations are shown as ambiguous. The existing outbox, event store, incident records and SSE feed supply the dashboard. Session end and recorded objective verification are separate.

Task status is derived from native evidence. Windows process timeout, operator interruption and model outcomes do not have a signed backend receipt. An apparently running session may be interrupted when SessionEnd is missing.
