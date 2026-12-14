# QUANTNEXUS startup for Windows.
# This script does not enable live trading and does not place orders.

$ErrorActionPreference = "Continue"
Write-Host "QUANTNEXUS"
Write-Host "This script does not enable live trading."
Write-Host "Live broker execution is not part of this build."

function Test-Tool {
    param([string]$Name)
    return [bool](Get-Command $Name -ErrorAction SilentlyContinue)
}

$python = $null
foreach ($candidate in @("py", "python", "python3")) {
    if (Test-Tool $candidate) {
        $python = $candidate
        break
    }
}

if (-not $python) {
    Write-Host "Python was not found on PATH. Install Python 3.11 or newer from python.org."
    exit 1
}

& $python -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 11) else 1)"
if ($LASTEXITCODE -ne 0) {
    Write-Host "Python is older than 3.11. QUANTNEXUS expects Python 3.11 or newer."
    exit 1
}
Write-Host "Python check passed using '$python'."

if (-not (Test-Tool "node")) {
    Write-Host "Node.js was not found on PATH. Install a current Node.js LTS."
    exit 1
}
$nodeVersion = node --version
Write-Host "Node.js check passed ($nodeVersion)."

$backendEnv = Join-Path $PSScriptRoot "..\backend\.env"
if (Test-Path $backendEnv) {
    $envText = Get-Content $backendEnv -Raw
    if ($envText -match 'QUANTNEXUS_LIVE_TRADING_ENABLED\s*=\s*true') {
        Write-Host "WARNING: backend/.env asks for live trading. This script will not start it."
        Write-Host "Remove that setting. The live broker is not wired, and orders in live mode are rejected."
    } else {
        Write-Host "backend/.env does not turn live trading on."
    }
} else {
    Write-Host "No backend/.env file. Defaults apply: live trading disabled, paper mode."
    Write-Host "Copy backend/.env.example to backend/.env and set a local database URL if you use Postgres."
}

$env:QUANTNEXUS_LIVE_TRADING_ENABLED = "false"
$backend = (Resolve-Path (Join-Path $PSScriptRoot "..\backend")).Path
$frontend = (Resolve-Path (Join-Path $PSScriptRoot "..\frontend")).Path
$nextBin = Join-Path $frontend "node_modules\next\dist\bin\next"

if (-not (Test-Path $nextBin)) {
    Write-Host "frontend dependencies are missing. From frontend, run npm install, then run this script again."
    exit 1
}

Start-Process -FilePath $python -ArgumentList @("-m", "uvicorn", "quantnexus.main:app", "--host", "127.0.0.1", "--port", "8000") -WorkingDirectory $backend -WindowStyle Hidden

$apiReady = $false
for ($i = 0; $i -lt 40; $i++) {
    try {
        $health = Invoke-WebRequest -Uri "http://127.0.0.1:8000/health" -UseBasicParsing -TimeoutSec 2
        if ($health.StatusCode -eq 200) {
            $apiReady = $true
            break
        }
    } catch {
        Start-Sleep -Milliseconds 250
    }
}
if (-not $apiReady) {
    Write-Host "The API did not become ready. The command center was not started."
    exit 1
}

Push-Location $frontend
npm run build
if ($LASTEXITCODE -ne 0) {
    Pop-Location
    Write-Host "The command center build failed. It was not started."
    exit 1
}
Pop-Location

Start-Process -FilePath "node" -ArgumentList @($nextBin, "start", "-H", "127.0.0.1", "-p", "3010") -WorkingDirectory $frontend -WindowStyle Hidden

$webReady = $false
for ($i = 0; $i -lt 40; $i++) {
    try {
        $page = Invoke-WebRequest -Uri "http://127.0.0.1:3010/health" -UseBasicParsing -TimeoutSec 2
        if ($page.StatusCode -eq 200) {
            $webReady = $true
            break
        }
    } catch {
        Start-Sleep -Milliseconds 250
    }
}
if (-not $webReady) {
    Write-Host "The command center did not become ready."
    exit 1
}

Write-Host "http://127.0.0.1:3010"
Write-Host "This script does not enable live trading."
