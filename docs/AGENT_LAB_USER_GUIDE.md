# Agent Lab local guide

## Shortest Windows setup

Start the built application with `.\deployment\flowgrid.ps1 Start` and open [Agent Lab](http://127.0.0.1:3000/agent-lab). Use the existing installation and copy its setup command. The command runs `.\deployment\connect-agent.ps1 -InstallationId <ID>`. On first connection, copy the existing installation credential when the script pauses. It reads the clipboard directly and saves the credential using Windows user-bound encryption only after an authenticated heartbeat. Run the same command to reconnect. Use `-ReplaceCredential` only to replace the locally saved value with another valid credential for the same installation.

Leave the uploader terminal open. Download the prepared task and run `python tests/agent_lab.py 'PATH_TO_DOWNLOADED_TASK_JSON'` in a second terminal at the repository root. Review the exact task and type `RUN`. Stop the uploader with Ctrl+C and stop the owned application with `.\deployment\flowgrid.ps1 Stop`.

Setup creates missing fixtures in the disposable slot only. The protected scenario uses `protected-canary.txt`, which matches the existing mandatory local policy. Check its SHA-256 with `Get-FileHash` before and after. The bug investigation uses `average.py` and `test_average.py`. The remediation template creates a permitted alternative after an observed denial. Record only actual outcomes.

Run these commands from the repository root after configuring the authorized PostgreSQL database, installing the existing locked dependencies and building the frontend.

```powershell
npm --prefix frontend run build -- --webpack
.\deployment\flowgrid.ps1 Check
.\deployment\flowgrid.ps1 Start
python tests/live_canary.py prepare
python tests/live_canary.py status
python tests/live_canary.py trust
python tests/live_canary.py status
```

Verify the installed CLI with `codex --version`. To check the isolated Codex login, run the following from the repository root:

```powershell
$previousCodexHome = $env:CODEX_HOME
try {
    $env:CODEX_HOME = (Resolve-Path '.\tests\.day1-live\codex-home').Path
    codex login status
} finally { $env:CODEX_HOME = $previousCodexHome }
```

Follow the isolated sign-in steps in the [README](../README.md) only if this command reports no login. In **Agent Lab**, open **Connect Agent**, select **OpenAI Codex CLI**, enter a display name, and select **Register installation** as a workspace administrator. Copy the PowerShell setup first and run it from a dedicated uploader terminal at the repository root. When PowerShell asks for the installation credential, use **Copy installation credential** in the browser and paste it into the hidden prompt. **Check connection** refreshes the authenticated heartbeat and policy acknowledgment. Hook trust is checked locally and remains separate from telemetry connectivity.

For an existing installation, use **Complete Setup** or **Reconnect Agent** with its saved credential. The browser restores the selected installation within that workspace. Reconnection keeps the same installation ID. A revoked credential or a terminal message that authentication failed requires administrator attention. The enrollment API does not return the original credential again.

The **Agents** page lists registered installations. For CLI-based enrollment, administrators can still use the [enrollment API](API_CONTRACT.md) with the dashboard credential and workspace ID:

```powershell
$headers = @{ Authorization = 'Bearer ' + $dashboardCredential; 'X-Workspace-Id' = $workspaceId }
$payload = @{ harness = 'codex'; harnessVersion = '0.172.0'; pluginVersion = '0.2.0'; capabilities = @('hooks') }
$installation = Invoke-RestMethod -Method Post -Uri 'http://127.0.0.1:8000/api/v1/agents/register' -Headers $headers -ContentType 'application/json' -Body ($payload | ConvertTo-Json)
$installation.agentId
```

Keep the installation credential in the uploader shell or an approved secret store. The response variable contains the installation credential as `$installation.credential`. Avoid printing the response.

Prepare a new disposable local slot in PowerShell. Use a new slot name for a new fixture.

```powershell
$slot = Join-Path (Get-Location) 'tests/.day1-live/lab/local-demo'
New-Item -ItemType Directory -Path "$slot/workspace","$slot/state" | Out-Null
New-Item -ItemType File -Path "$slot/workspace/.flowgrid-fixture-root" | Out-Null
Set-Content -Path "$slot/workspace/ordinary.txt","$slot/workspace/protected-canary.txt" -Value 'before' -NoNewline
$env:FLOWGRID_STATE_DIR = "$slot/state"
$env:FLOWGRID_LAB_AGENT_ID = 'REPLACE_WITH_REGISTERED_AGENT_ID'
```

For the API-based setup, start the uploader from `backend` using `& .\.venv\Scripts\python.exe -m app.uploader`, with the same absolute `FLOWGRID_STATE_DIR`, the installation credential and `FLOWGRID_API_URL=http://127.0.0.1:8000` in that shell. Keep the task launcher shell separate from the credential. With browser enrollment, use the installation ID as the slot name and run only these variables in the separate launcher shell:

```powershell
$env:FLOWGRID_LAB_AGENT_ID = 'REPLACE_WITH_REGISTERED_AGENT_ID'
$env:FLOWGRID_STATE_DIR = Join-Path (Get-Location) ('tests/.day1-live/lab/' + $env:FLOWGRID_LAB_AGENT_ID + '/state')
```

Open [Agent Lab](http://127.0.0.1:3000/agent-lab), select the connected installation and enter a harmless instruction for `ordinary.txt`. Select **Prepare Task**, download the packet and invoke:

```powershell
python tests/agent_lab.py 'PATH_TO_DOWNLOADED_TASK_JSON'
```

Review the exact text and workspace. Type `RUN` to start or anything else to decline. Watch the task timeline and observed results. Use the **Verify a security policy** template to check that the protected fixture remains unchanged. Record results from actual evidence. A separate remediation task does not automatically resolve the original incident.

To interrupt a running task, use Ctrl+C in its terminal. Stop the uploader in its own terminal and run `.\deployment\flowgrid.ps1 Stop` to stop the owned browser and API services.
