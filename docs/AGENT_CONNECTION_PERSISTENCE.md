# Agent connection persistence

The registration API already committed installation and credential-digest rows to PostgreSQL and scoped inventory queries to the authenticated workspace. Agent Lab initially set the selection to an empty string on every remount and looked up only that ID. It always rendered Connect Agent. Opening the panel with an existing installation also rendered a new-registration form whenever the one-time credential receipt was absent. This made a persisted installation look unconfigured after refresh or navigation. Backend stream connectivity represented the dashboard's connection to the API, independent of the uploader.

Agent Lab now retains explicit selections per workspace for the browser session. After loading inventory it validates the selection against the returned rows, prefers an online installation when no valid preference exists, and otherwise selects an existing installation. A disconnected record stays in the dropdown. The selected record drives task preparation, diagnostics and the local setup command. New registration is available through a separate explicit action.

The dashboard shows separate registration, workspace, last heartbeat, credential acknowledgment, connection, policy synchronization and native trust information. Missing heartbeat prompts Complete Setup. Stale or disconnected installations prompt Reconnect Agent. Uploader authentication errors print sanitized recovery guidance locally. The installation credential is never regenerated on reconnect. See the [PowerShell setup guide](AGENT_LAB_USER_GUIDE.md).

The uploader's heartbeat can establish credential acceptance and connectivity at the recorded time. The local launcher still independently verifies hook trust, workspace path and operator confirmation. A token lost after issuance cannot be recovered from its database digest.

## Verification

Playwright observed HTTP 201 from registration and queried PostgreSQL directly for the matching installation in the disposable workspace. The same ID survived reload, Agents navigation, a switch to an empty second workspace and back, and a FastAPI restart. The test stopped the actual uploader, waited for disconnect, and confirmed the installation remained selected. Starting the uploader with the original credential restored an authenticated heartbeat. A second PostgreSQL check still found exactly one installation. Native Codex then changed the ordinary fixture and AgentGuard denied the protected edit. The protected SHA-256 was unchanged. Agent Lab and Orbit showed the corresponding decisions.

Both Playwright scenarios passed. The backend passed 16 tests with the opt-in benchmark skipped. The plugin passed 27 tests, and both frontend unit tests, ESLint, Ruff and the production Webpack build passed. The browser test shortened the isolated backend heartbeat interval to five seconds and waited for the genuine disconnect threshold. The existing browser policy assignment and acknowledgment regression passed.

[Before](screenshots/agent-lab-connection-before.png) · [Connected](screenshots/agent-lab-connected.png) · [Disconnected with the installation retained](screenshots/agent-lab-reconnect.png)
