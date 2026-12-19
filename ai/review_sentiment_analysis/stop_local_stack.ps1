param()

$ErrorActionPreference = "Stop"
$serviceDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$pythonExe = [IO.Path]::GetFullPath((Join-Path $serviceDir ".venv\Scripts\python.exe"))
$nodeExe = [IO.Path]::GetFullPath((Get-Command node.exe -ErrorAction Stop).Source)
$statePath = Join-Path $env:LOCALAPPDATA "GethevaReviewSentiment\local_stack.state.json"

if (-not (Test-Path -LiteralPath $statePath -PathType Leaf)) {
    Write-Host "No local sentiment stack state file found. No owned processes were stopped."
    exit 0
}

$state = Get-Content -LiteralPath $statePath -Raw | ConvertFrom-Json

function Get-OwnedProcess {
    param(
        [int]$ProcessId,
        [string]$ExpectedExecutable,
        [string]$ExpectedArgument,
        [string]$ExpectedStartTimeUtc,
        [string]$Label
    )

    $process = Get-Process -Id $ProcessId -ErrorAction SilentlyContinue
    if (-not $process) { return $null }

    $actualStart = $process.StartTime.ToUniversalTime()
    $expectedStart = [DateTime]::Parse($ExpectedStartTimeUtc).ToUniversalTime()
    if ([Math]::Abs(($actualStart - $expectedStart).TotalSeconds) -gt 2) {
        throw "$Label PID $ProcessId does not have the recorded start time; refusing to stop it."
    }

    $record = Get-CimInstance Win32_Process -Filter "ProcessId = $ProcessId" -ErrorAction Stop
    $actualExecutable = if ($record.ExecutablePath) { [IO.Path]::GetFullPath($record.ExecutablePath) } else { "" }
    if ($actualExecutable -ine $ExpectedExecutable -or $record.CommandLine -notmatch [regex]::Escape($ExpectedArgument)) {
        throw "$Label PID $ProcessId is not the process recorded by this launcher; refusing to stop it."
    }
    return $process
}

$node = Get-OwnedProcess `
    -ProcessId ([int]$state.nodePid) `
    -ExpectedExecutable $nodeExe `
    -ExpectedArgument "server.js" `
    -ExpectedStartTimeUtc $state.nodeStartTimeUtc `
    -Label "Node backend"

$python = Get-OwnedProcess `
    -ProcessId ([int]$state.pythonPid) `
    -ExpectedExecutable $pythonExe `
    -ExpectedArgument "app.py" `
    -ExpectedStartTimeUtc $state.pythonStartTimeUtc `
    -Label "Flask service"

if ($node) {
    Stop-Process -Id $node.Id -Force
    Write-Host "Stopped launcher-owned Node backend PID $($node.Id)."
}
if ($python) {
    Stop-Process -Id $python.Id -Force
    Write-Host "Stopped launcher-owned Flask service PID $($python.Id)."
}

Remove-Item -LiteralPath $statePath -Force
Write-Host "Local sentiment stack stopped."
