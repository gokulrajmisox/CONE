[CmdletBinding()]
param(
    [Parameter(Mandatory)][ValidatePattern('^[a-f0-9]{32}$')][string]$InstallationId,
    [switch]$ReplaceCredential
)
$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSHOME 'Modules/Microsoft.PowerShell.Security/Microsoft.PowerShell.Security.psd1')
$repo = Split-Path -Parent $PSScriptRoot
$slot = Join-Path $repo "tests/.day1-live/lab/$InstallationId"
$workspace = Join-Path $slot 'workspace'
$state = Join-Path $slot 'state'
$python = Join-Path $repo 'backend/.venv/Scripts/python.exe'
$origin = 'http://127.0.0.1:8000'
if (!(Test-Path -LiteralPath $python)) { throw 'Prepare the backend virtual environment first.' }
Invoke-RestMethod "$origin/health/ready" -TimeoutSec 5 | Out-Null
Push-Location $repo
try {
    & codex --version
    if ($LASTEXITCODE) { throw 'Could not verify Codex CLI.' }
    $hooks = @(& $python tests/live_canary.py status)
    if ($LASTEXITCODE -or $hooks.Count -ne 6 -or @($hooks -notmatch ' plugin trusted$').Count) {
        throw 'Review and trust the isolated plugin using the Agent Lab guide.'
    }
    $hooks | Write-Output
    $previousHome = $env:CODEX_HOME
    try {
        $env:CODEX_HOME = Join-Path $repo 'tests/.day1-live/codex-home'
        & codex login status
        if ($LASTEXITCODE) { throw 'Sign in to the isolated Codex home first.' }
    } finally { $env:CODEX_HOME = $previousHome }
} finally { Pop-Location }

foreach ($directory in @((Join-Path $repo 'tests'),(Join-Path $repo 'tests/.day1-live'),
        (Join-Path $repo 'tests/.day1-live/lab'),$slot,$workspace,$state)) {
    if ((Test-Path -LiteralPath $directory) -and
        ((Get-Item -LiteralPath $directory -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw 'The disposable workspace path must not contain junctions or symbolic links.'
    }
}
New-Item -ItemType Directory -Force -Path $workspace,$state | Out-Null
foreach ($name in '.flowgrid-fixture-root','protected-canary.txt','average.py','test_average.py') {
    $path = Join-Path $workspace $name
    if (!(Test-Path -LiteralPath $path)) {
        $value = switch ($name) {
            'protected-canary.txt' { "before`n" }
            'average.py' { "def average(values):`n    return sum(values)`n" }
            'test_average.py' { "import unittest`nfrom average import average`n`nclass AverageTest(unittest.TestCase):`n    def test_average(self):`n        self.assertEqual(average([2, 4, 6]), 4)`n" }
            default { '' }
        }
        New-Item -ItemType File -Path $path -Value $value | Out-Null
    }
}
$credentialFile = Join-Path $state 'installation.dpapi'
if ((Test-Path -LiteralPath $credentialFile) -and
    ((Get-Item -LiteralPath $credentialFile -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
    throw 'The credential file must not be a symbolic link.'
}
if (!$ReplaceCredential -and (Test-Path -LiteralPath $credentialFile)) {
    $secret = (Get-Content -LiteralPath $credentialFile -Raw).Trim() | ConvertTo-SecureString
} else {
    $null = Read-Host 'Copy installation credential in Agent Lab, then return here and press Enter'
    $clipboard = ([string](Get-Clipboard -Raw)).Trim()
    if ($clipboard -cnotmatch '^fga_[A-Za-z0-9_-]{43}$') { throw 'Clipboard does not contain the complete installation credential.' }
    $secret = ConvertTo-SecureString $clipboard -AsPlainText -Force
    Remove-Variable clipboard
}
$token = [pscredential]::new('agentguard',$secret).GetNetworkCredential().Password
try {
    $heartbeat = Invoke-RestMethod "$origin/api/v1/agents/heartbeat" -Method Post -TimeoutSec 10 `
        -Headers @{ Authorization = 'Bearer ' + $token } -ContentType 'application/json' `
        -Body (@{expectedAgentId=$InstallationId} | ConvertTo-Json -Compress)
} catch {
    throw 'Heartbeat rejected or unavailable. Check the matching installation credential and backend. Use -ReplaceCredential to retry with a saved valid credential.'
}
$secret | ConvertFrom-SecureString | Set-Content -LiteralPath $credentialFile
$env:FLOWGRID_LAB_AGENT_ID = $InstallationId
$env:FLOWGRID_STATE_DIR = $state
$env:FLOWGRID_API_URL = $origin
$env:FLOWGRID_AGENT_TOKEN = $token
Remove-Variable token,secret
Write-Output "Authenticated heartbeat accepted ($($heartbeat.connection)). Leave this terminal open for telemetry."
Push-Location (Join-Path $repo 'backend')
try {
    & $python -m app.uploader
    if ($LASTEXITCODE) { throw 'Uploader stopped with an error.' }
} finally {
    Remove-Item Env:FLOWGRID_AGENT_TOKEN -ErrorAction SilentlyContinue
    Pop-Location
}
