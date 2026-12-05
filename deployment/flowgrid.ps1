[CmdletBinding()]
param(
    [ValidateSet('Start','Stop','Check','Migrate','Demo','Status')] [string]$Action = 'Start',
    [switch]$Uploader,
    [ValidateRange(1,65535)] [int]$BackendPort = 8000,
    [ValidateRange(1,65535)] [int]$FrontendPort = 3000
)
$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent $PSScriptRoot
$Backend = Join-Path $Repo 'backend'
$Frontend = Join-Path $Repo 'frontend'
$Python = Join-Path $Backend '.venv/Scripts/python.exe'
$Node = (Get-Command node.exe -ErrorAction Stop).Source
$Runtime = Join-Path $Backend '.cache/application'
New-Item -ItemType Directory -Force -Path $Runtime | Out-Null
$Registry = Join-Path $Runtime 'processes.json'
$Lock = $null
$BackendOrigin = "http://127.0.0.1:$BackendPort"
$FrontendOrigin = "http://127.0.0.1:$FrontendPort"

function Owned-Processes {
    if (!(Test-Path -LiteralPath $Registry)) { return }
    # Assign first so foreach enumerates the decoded array on Windows PowerShell 5.1.
    $Records = Get-Content -LiteralPath $Registry -Raw | ConvertFrom-Json
    foreach ($Record in $Records) {
        $ProcessId = 0
        if ($null -eq $Record -or ![int]::TryParse([string]$Record.id, [ref]$ProcessId) -or $ProcessId -le 0) { continue }
        $Process = Get-Process -Id $ProcessId -ErrorAction SilentlyContinue
        if ($Process -and $Process.StartTime.ToUniversalTime().Ticks.ToString() -eq $Record.started -and
            [string]::Equals($Process.Path,$Record.executable,[StringComparison]::OrdinalIgnoreCase)) {
            [pscustomobject]@{ Record=$Record; Process=$Process }
        }
    }
}

function Stop-Owned {
    $Owned = @(Owned-Processes)
    [array]::Reverse($Owned)
    foreach ($Item in $Owned) {
        # Windows virtual-environment launchers can own the listening process as a child.
        & "$env:SystemRoot/System32/taskkill.exe" /PID $Item.Process.Id /T /F | Out-Null
        if ($LASTEXITCODE -ne 0 -and !$Item.Process.HasExited) { throw 'Could not stop the owned process tree.' }
        if (!$Item.Process.WaitForExit(10000)) { throw 'An owned process did not exit.' }
    }
    Set-Content -LiteralPath $Registry -Value '[]'
}

function Validate-Environment {
    if (!(Test-Path -LiteralPath $Python)) { throw 'Create the backend virtual environment first. See README.md.' }
    if (!(Test-Path -LiteralPath (Join-Path $Frontend 'node_modules/next/dist/bin/next'))) {
        throw 'Install the locked frontend packages first. See README.md.'
    }
    Push-Location $Backend
    try {
        & $Python -m app.readiness
        if ($LASTEXITCODE -ne 0) { throw 'Database readiness verification failed.' }
    } finally { Pop-Location }
}

function Invoke-Migration {
    Push-Location $Backend
    try {
        & $Python -m app.readiness --migrate
        if ($LASTEXITCODE -ne 0) { throw 'Application migration failed. Check the configured database and migration permissions.' }
    } finally { Pop-Location }
}

function Start-Owned([string]$Name,[string]$Executable,[string[]]$Arguments,[string]$Directory,[string[]]$EnvironmentKeys) {
    $Keep = @{}
    foreach ($Key in $EnvironmentKeys) {
        $Keep[$Key] = [Environment]::GetEnvironmentVariable($Key,'Process')
        [Environment]::SetEnvironmentVariable($Key,$null,'Process')
    }
    try {
        $Process = Start-Process -FilePath $Executable -ArgumentList $Arguments -WorkingDirectory $Directory -PassThru -WindowStyle Hidden `
            -RedirectStandardOutput (Join-Path $Runtime "$Name.out.log") -RedirectStandardError (Join-Path $Runtime "$Name.err.log")
        if ($Process.HasExited) { throw "$Name exited during launch." }
        $Record = [pscustomobject]@{ name=$Name; id=$Process.Id; started=$Process.StartTime.ToUniversalTime().Ticks.ToString(); executable=$Process.Path }
        $Existing = @(Owned-Processes | ForEach-Object { $_.Record })
        ConvertTo-Json -InputObject @($Existing + $Record) -Compress | Set-Content -LiteralPath $Registry
        return $Process
    } finally {
        foreach ($Key in $EnvironmentKeys) { [Environment]::SetEnvironmentVariable($Key,$Keep[$Key],'Process') }
    }
}

function Wait-Ready([string]$Url,[Diagnostics.Process]$Process) {
    for ($Try = 0; $Try -lt 40; $Try++) {
        if ($Process.HasExited) { throw 'An owned service exited before readiness. Review its private log.' }
        try { if ((Invoke-WebRequest -UseBasicParsing -Uri $Url -TimeoutSec 1).StatusCode -eq 200) { return } } catch {}
        Start-Sleep -Milliseconds 500
    }
    throw 'An owned service timed out before readiness.'
}

try {
    if ($Action -in 'Start','Stop','Migrate') {
        try { $Lock = [IO.File]::Open((Join-Path $Runtime 'operation.lock'), 'OpenOrCreate', 'ReadWrite', 'None') }
        catch [IO.IOException] { throw 'Another application lifecycle operation is in progress.' }
    }
    switch ($Action) {
        'Stop' { Stop-Owned; Write-Output 'Owned services stopped.' }
        'Status' { Owned-Processes | ForEach-Object { "$($_.Record.name) running (PID $($_.Record.id))" } }
        'Check' { Validate-Environment; Write-Output 'Local environment and PostgreSQL reachable.' }
        'Migrate' { Validate-Environment; Invoke-Migration }
        'Demo' {
            if ($Uploader -and ($env:FLOWGRID_TEST_DATABASE -ne '1' -or !$env:FLOWGRID_AGENT_TOKEN -or $BackendPort -ne 8000)) {
                throw 'Demo delivery requires a disposable database, an installation token, and backend port 8000.'
            }
            $Run = Join-Path $Repo ("tests/.day1-live/runs/" + [guid]::NewGuid().ToString('N'))
            & $Python (Join-Path $Repo 'tests/live_canary.py') run --out $Run
            if ($LASTEXITCODE -ne 0) { throw 'Native demo failed. Review the sanitized canary output.' }
            if ($Uploader) {
                $env:FLOWGRID_NATIVE_RUN = $Run
                $env:FLOWGRID_TEST_AGENT_TOKEN = $env:FLOWGRID_AGENT_TOKEN
                foreach ($Case in 'allow','deny') {
                    & $Python (Join-Path $Repo 'frontend/tests/native_fixture.py') $Case
                    if ($LASTEXITCODE -ne 0) { throw 'Native demo delivery failed.' }
                }
                Write-Output 'Native demo evidence delivered to the dashboard backend.'
            }
        }
        'Start' {
            if (@(Owned-Processes).Count) { throw 'An owned application is already running. Use Stop first.' }
            foreach ($Port in @($BackendPort,$FrontendPort)) {
                $Probe = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback,$Port)
                try { $Probe.Start() } catch { throw "Port $Port is unavailable. Choose a different port." } finally { $Probe.Stop() }
            }
            if ($BackendPort -eq $FrontendPort) { throw 'Backend and frontend ports must be distinct.' }
            if ($Uploader -and (!$env:FLOWGRID_AGENT_TOKEN -or !$env:FLOWGRID_STATE_DIR)) {
                throw 'Uploader requires FLOWGRID_AGENT_TOKEN and FLOWGRID_STATE_DIR.'
            }
            if (!(Test-Path -LiteralPath (Join-Path $Frontend '.next/BUILD_ID'))) { throw 'Run the frontend production build first.' }
            Validate-Environment
            Invoke-Migration
            try {
                $BackendProcess = Start-Owned 'backend' $Python @('-m','uvicorn','app.main:app','--host','127.0.0.1','--port',"$BackendPort",'--no-access-log') $Backend @('FLOWGRID_AGENT_TOKEN','FLOWGRID_APPROVED_POLICY_SHA256')
                Wait-Ready "$BackendOrigin/health/ready" $BackendProcess
                $env:FLOWGRID_BACKEND_URL = $BackendOrigin
                $env:FLOWGRID_DASHBOARD_ORIGIN = $FrontendOrigin
                $env:NEXT_TELEMETRY_DISABLED = '1'
                $FrontendProcess = Start-Owned 'frontend' $Node @('node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',"$FrontendPort") $Frontend @('DATABASE_URL','MIGRATION_DATABASE_URL','NEON_DATABASE_URL','FLOWGRID_AGENT_TOKEN','FLOWGRID_APPROVED_POLICY_SHA256')
                Wait-Ready $FrontendOrigin $FrontendProcess
                if ($Uploader) {
                    $env:FLOWGRID_API_URL = $BackendOrigin
                    $null = Start-Owned 'uploader' $Python @('-m','app.uploader') $Backend @('DATABASE_URL','MIGRATION_DATABASE_URL','NEON_DATABASE_URL')
                }
                Write-Output "Dashboard: $FrontendOrigin"
            } catch { Stop-Owned; throw }
        }
    }
} finally { if ($Lock) { $Lock.Dispose() } }
