$ErrorActionPreference = "Stop"

$serviceDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$repoRoot = Split-Path -Parent (Split-Path -Parent $serviceDir)
$serverDir = Join-Path $repoRoot "server"
$pythonExe = Join-Path $serviceDir ".venv\Scripts\python.exe"
$nodeExe = (Get-Command node.exe -ErrorAction Stop).Source
$port = 5050
$backendPort = 3132
$stateDirectory = Join-Path $env:LOCALAPPDATA "GethevaReviewSentiment"
$statePath = Join-Path $stateDirectory "local_stack.state.json"

function Get-ListenerProcessIds {
    param([int]$ListenPort)
    $lines = @(netstat -ano | Select-String "(:|\])$ListenPort\s+.*LISTENING")
    return @($lines | ForEach-Object { [int](($_ -split "\s+")[-1]) } | Sort-Object -Unique)
}

function Get-BackendOwnerDescription {
    param([int[]]$ProcessIds)
    try {
        $records = @(Get-CimInstance Win32_Process -ErrorAction Stop | Where-Object { $_.ProcessId -in $ProcessIds })
        if ($records.Count -eq 0) { return "process details unavailable" }
        return (($records | ForEach-Object { "PID $($_.ProcessId): $($_.CommandLine)" }) -join " | ")
    }
    catch {
        return "process details unavailable ($($_.Exception.Message))"
    }
}

if (-not (Test-Path -LiteralPath $pythonExe -PathType Leaf)) {
    throw "The project virtual-environment Python executable is missing."
}

if (Test-Path -LiteralPath $statePath -PathType Leaf) {
    throw "A local sentiment stack state file already exists at $statePath. Run stop_local_stack.ps1 or inspect the owned processes before starting another stack."
}

$existingBackendIds = @(Get-ListenerProcessIds -ListenPort $backendPort)
if ($existingBackendIds.Count -gt 0) {
    $owners = Get-BackendOwnerDescription -ProcessIds $existingBackendIds
    throw "Backend port $backendPort is already in use by $($existingBackendIds -join ','). Refusing to start a duplicate Node backend. $owners"
}

& (Join-Path $serviceDir "stop_local_sentiment.ps1") -ReclaimVerified
$listeners = @(netstat -ano | Select-String "127\.0\.0\.1:$port.*LISTENING")
if ($listeners.Count -gt 0) {
    $owners = ($listeners | ForEach-Object { ($_ -split "\s+")[-1] } | Sort-Object -Unique) -join ","
    throw "Port $port is occupied by process ID(s) $owners. Refusing to start another sentiment service."
}

$randomBytes = New-Object byte[] 32
$randomGenerator = [System.Security.Cryptography.RandomNumberGenerator]::Create()
try {
    $randomGenerator.GetBytes($randomBytes)
}
finally {
    $randomGenerator.Dispose()
}
$localToken = [Convert]::ToBase64String($randomBytes)

$env:SENTIMENT_API_TOKEN = $localToken
$env:SENTIMENT_SERVICE_URL = "http://127.0.0.1:$port"
$env:SENTIMENT_SERVICE_TOKEN = $localToken
$env:SENTIMENT_REQUEST_TIMEOUT_MS = "10000"
$env:SENTIMENT_ANALYSIS_ENABLED = "true"

$logDirectory = Join-Path $env:LOCALAPPDATA "GethevaReviewSentiment"
New-Item -ItemType Directory -Path $logDirectory -Force | Out-Null
$stdoutLog = Join-Path $logDirectory "flask.stdout.log"
$stderrLog = Join-Path $logDirectory "flask.stderr.log"

$pythonProcess = Start-Process `
    -FilePath $pythonExe `
    -ArgumentList "app.py" `
    -WorkingDirectory $serviceDir `
    -WindowStyle Hidden `
    -RedirectStandardOutput $stdoutLog `
    -RedirectStandardError $stderrLog `
    -PassThru
$nodeProcess = $null

try {
    $ready = $false
    for ($attempt = 0; $attempt -lt 20; $attempt += 1) {
        Start-Sleep -Milliseconds 500
        try {
            $health = Invoke-RestMethod -UseBasicParsing -Uri "http://127.0.0.1:$port/health" -TimeoutSec 2
            if ($health.status -eq "ok") {
                $ready = $true
                break
            }
        }
        catch {
            if ($pythonProcess.HasExited) {
                throw "The Flask service exited during startup."
            }
        }
    }
    if (-not $ready) {
        throw "The Flask health endpoint did not become ready."
    }

    $headers = @{ Authorization = "Bearer $localToken" }
    $body = @{ review = "The room was clean and comfortable." } | ConvertTo-Json -Compress
    $prediction = Invoke-RestMethod `
        -Method Post `
        -UseBasicParsing `
        -Uri "http://127.0.0.1:$port/predict" `
        -Headers $headers `
        -ContentType "application/json" `
        -Body $body `
        -TimeoutSec 30
    if ($prediction.status -ne "COMPLETED" -or $prediction.sentiment -notin @("Positive", "Negative")) {
        throw "The authenticated model readiness check returned an invalid result."
    }

    Write-Host "Sentiment service ready on http://127.0.0.1:$port (PID $($pythonProcess.Id))."
    Write-Host "Starting the Node backend with the same process-scoped sentiment token."
    $nodeStdoutLog = Join-Path $logDirectory "node.stdout.log"
    $nodeStderrLog = Join-Path $logDirectory "node.stderr.log"
    $nodeProcess = Start-Process `
        -FilePath $nodeExe `
        -ArgumentList "server.js" `
        -WorkingDirectory $serverDir `
        -WindowStyle Hidden `
        -RedirectStandardOutput $nodeStdoutLog `
        -RedirectStandardError $nodeStderrLog `
        -PassThru

    $backendReady = $false
    for ($attempt = 0; $attempt -lt 30; $attempt += 1) {
        Start-Sleep -Milliseconds 500
        if ($nodeProcess.HasExited) {
            $tail = (Get-Content $nodeStderrLog -Tail 20 -ErrorAction SilentlyContinue) -join "`n"
            throw "The Node backend exited during startup. $tail"
        }
        $backendIds = @(Get-ListenerProcessIds -ListenPort $backendPort)
        if ($backendIds.Count -eq 1 -and $backendIds[0] -eq $nodeProcess.Id) {
            $backendReady = $true
            break
        }
    }
    if (-not $backendReady) {
        throw "The Node backend did not become the sole listener on port $backendPort."
    }
    Write-Host "Node backend ready on port $backendPort (PID $($nodeProcess.Id))."

    New-Item -ItemType Directory -Path $stateDirectory -Force | Out-Null
    $state = [ordered]@{
        launcherPid = $PID
        pythonPid = $pythonProcess.Id
        pythonStartTimeUtc = $pythonProcess.StartTime.ToUniversalTime().ToString("o")
        nodePid = $nodeProcess.Id
        nodeStartTimeUtc = $nodeProcess.StartTime.ToUniversalTime().ToString("o")
    }
    $state | ConvertTo-Json | Set-Content -LiteralPath $statePath -Encoding UTF8
    Write-Host "Local stack is running. Stop it with stop_local_stack.ps1."

    # Keep this launcher alive for the lifetime of its owned Node process.
    # Suppress Wait-Process output so a Boolean/status value is never mistaken
    # for a process exit signal.
    $null = Wait-Process -Id $nodeProcess.Id
}
finally {
    if ($nodeProcess -and -not $nodeProcess.HasExited) {
        Stop-Process -Id $nodeProcess.Id -Force -ErrorAction SilentlyContinue
        $null = $nodeProcess.WaitForExit(5000)
    }
    if ($pythonProcess) { & (Join-Path $serviceDir "stop_local_sentiment.ps1") -RootProcessId $pythonProcess.Id }
    if (Test-Path -LiteralPath $statePath -PathType Leaf) {
        try {
            $savedState = Get-Content -LiteralPath $statePath -Raw | ConvertFrom-Json
            $currentNodePid = 0
            if ($nodeProcess) { $currentNodePid = [int]$nodeProcess.Id }
            if ([int]$savedState.launcherPid -eq $PID -or [int]$savedState.nodePid -eq $currentNodePid) {
                Remove-Item -LiteralPath $statePath -Force -ErrorAction SilentlyContinue
            }
        }
        catch { }
    }
}
