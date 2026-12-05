# Local integration demo

From the repository root, prepare the backend virtual environment and build the locked frontend once using the [README](../README.md). Provide an authorized PostgreSQL URL in the backend's ignored .env or via the process environment. Use a disposable separate database for demonstration. Start and verify the application with PowerShell.

Start PostgreSQL separately before running `Check`. In PowerShell, run each command on its own line. If `DATABASE_URL` is missing, use `backend/.env.example` as a template for `backend/.env` and set the URL for your authorized database. A value set only in a previous PowerShell session is unavailable to a new session.

```powershell
.\deployment\flowgrid.ps1 Check
.\deployment\flowgrid.ps1 Start
.\deployment\flowgrid.ps1 Status
```

Start applies migrations before launching the loopback backend and frontend. Open http://127.0.0.1:3000. Authenticate with your workspace's dashboard credential. An administrator registers the installation through the documented backend API. Keep the returned installation credential out of the dashboard fields and shell history. To launch the installation uploader together with the services, supply the installation credential and state directory as process environment variables and run `Start -Uploader` at the next startup.

For a native canary, prepare and review the isolated marketplace using the README. Invoke:

```powershell
.\deployment\flowgrid.ps1 Demo
```

The command uses actual Codex and synthetic files. It demonstrates an allowed patch, a protected denial, and a same-target native sandbox control. To deliver only the allow/deny telemetry to the running local dashboard, use `Demo -Uploader` with an explicitly authorized disposable database (`FLOWGRID_TEST_DATABASE=1`), the installation credential, and the default backend port. The flag in this mode replays the canary outbox once. It leaves the active configuration intact.

Observe the allowed and blocked spheres, open the linked incident, and inspect resolution evidence. A displayed native execution and an accepted test decision are separate. End the demo with:

```powershell
.\deployment\flowgrid.ps1 Stop
```

The scripts record PID, process start time, and executable for owned services. The database is operator-managed independently. Private application logs are written under the ignored backend cache.
