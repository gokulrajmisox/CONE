# Agent Lab connection fix

Connect Agent led to the read-only Agents inventory. The FastAPI enrollment route already existed and issued installation-scoped credentials for administrators, but the browser gateway had no enrollment route and Agent Lab had no registration form. A workspace with no enrolled installations correctly returned an empty list. Separately, the setup guide launched the uploader module from the repository root, where the Python app package is absent.

Agent Lab now uses the existing administrator-only enrollment endpoint. It records the display name in existing agent metadata, shows the workspace and disposable local scope, and keeps the one-time credential behind an explicit copy action. The PowerShell setup contains a hidden credential prompt and launches the uploader from the backend directory. The browser refreshes the authenticated workspace inventory and selects the new installation.

Credential acceptance is derived from the last authenticated heartbeat. The heartbeat can become stale, and a revoked credential is shown separately. Policy acknowledgment and native hook trust have separate labels. Local operator review and the launcher's trusted-hook checks remain required.

Follow the [local setup guide](AGENT_LAB_USER_GUIDE.md) for startup, Codex CLI login verification, plugin trust, replay-safe telemetry setup and local launch.

## Verification

Playwright opened the real registration interface, selected Codex CLI, received HTTP 201 from the authenticated enrollment gateway and started the actual Python uploader with the scoped credential. The UI selected the enrolled installation and reported credential acceptance at its first authenticated heartbeat. The same uploader delivered native events from two operator-confirmed Codex launches. The ordinary fixture changed, the protected fixture retained its SHA-256 and Agent Lab and the global Orbit showed the corresponding decisions. The disposable uploader was stopped after testing.

Both browser scenarios passed across separate runs. The backend passed 16 tests with the opt-in performance case skipped. The plugin passed 27 tests, including the Windows junction check. Two frontend unit tests, ESLint, Ruff and the production Webpack build passed. The browser test used a clean installation without a distributed policy assignment, so that installation correctly reported policy synchronization as unverified. The existing policy publication and acknowledgment scenario also passed.

[Registration](screenshots/agent-lab-registration.png) · [Authenticated connection](screenshots/agent-lab-connected.png)
