param(
    [int]$RootProcessId = 0,
    [switch]$ReclaimVerified
)

$ErrorActionPreference = "Stop"
$serviceDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$venvPython = [IO.Path]::GetFullPath((Join-Path $serviceDir ".venv\Scripts\python.exe"))

function Get-ServiceProcessRecords {
    try {
        return @(Get-CimInstance Win32_Process -ErrorAction Stop | Where-Object {
            $_.Name -match "^python(w)?\.exe$" -and
            $_.CommandLine -match '(?i)(^|[\\/\s])app\.py([\s"'']|$)'
        })
    }
    catch {
        throw "Unable to inspect process ancestry safely: $($_.Exception.Message)"
    }
}

function Get-VerifiedServiceIds {
    param(
        [object[]]$Records,
        [int]$RootId = 0
    )

    $ids = @{}
    $venvRoots = @($Records | Where-Object { $_.ExecutablePath -and [IO.Path]::GetFullPath($_.ExecutablePath) -ieq $venvPython })
    foreach ($record in $venvRoots) { $ids[[int]$record.ProcessId] = $true }
    if ($RootId -gt 0) { $ids[$RootId] = $true }

    do {
        $changed = $false
        foreach ($record in $Records) {
            $parent = [int]$record.ParentProcessId
            $id = [int]$record.ProcessId
            if (-not $ids.ContainsKey($id) -and $ids.ContainsKey($parent)) {
                $ids[$id] = $true
                $changed = $true
            }
        }
    } while ($changed)

    return @($ids.Keys | ForEach-Object { [int]$_ })
}

$records = Get-ServiceProcessRecords
$ids = Get-VerifiedServiceIds -Records $records -RootId $RootProcessId

if ($ReclaimVerified) {
    $listenerLines = @(netstat -ano | Select-String "127\.0\.0\.1:5050.*LISTENING")
    $listenerIds = @($listenerLines | ForEach-Object { [int](($_ -split "\s+")[-1]) } | Sort-Object -Unique)
    if ($listenerIds.Count -gt 0) {
        $unverified = @($listenerIds | Where-Object { $_ -notin $ids })
        if ($unverified.Count -gt 0) {
            throw "Port 5050 is occupied by an unverified process ID: $($unverified -join ','). Refusing to stop it."
        }
    }
}

if ($ids.Count -eq 0) {
    if ($ReclaimVerified) { Write-Host "No verified sentiment-service processes found." }
    exit 0
}

foreach ($id in $ids) {
    try { Stop-Process -Id $id -Force -ErrorAction Stop } catch [Microsoft.PowerShell.Commands.ProcessCommandException] { }
}

Start-Sleep -Milliseconds 500
$remaining = @(netstat -ano | Select-String "127\.0\.0\.1:5050.*LISTENING")
if ($remaining.Count -gt 0) {
    throw "A sentiment listener remains after stopping verified processes."
}

Write-Host "Stopped verified sentiment-service process tree: $($ids -join ',')."
