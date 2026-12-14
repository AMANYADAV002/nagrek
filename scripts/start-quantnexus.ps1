# QUANTNEXUS startup check for Windows.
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
} else {
    & $python -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 11) else 1)"
    if ($LASTEXITCODE -ne 0) {
        Write-Host "Python is older than 3.11. QUANTNEXUS expects Python 3.11 or newer."
    } else {
        Write-Host "Python check passed using '$python'."
    }
}

if (-not (Test-Tool "node")) {
    Write-Host "Node.js was not found on PATH. Install a current Node.js LTS."
} else {
    $nodeVersion = node --version
    Write-Host "Node.js check passed ($nodeVersion)."
}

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

Write-Host ""
Write-Host "Database:"
Write-Host "  Docker Compose in docker-compose.yml starts local Postgres only."
Write-Host "  If Docker is not running, the API still starts and reports the database unavailable."
Write-Host "  Tests use SQLite. That is not a production database."
Write-Host ""
Write-Host "Start the backend with live trading forced off in this window:"
Write-Host '  $env:QUANTNEXUS_LIVE_TRADING_ENABLED = "false"'
Write-Host "  cd backend"
Write-Host "  python -m uvicorn quantnexus.main:app --host 127.0.0.1 --port 8000"
Write-Host ""
Write-Host "Start the command center:"
Write-Host "  cd frontend"
Write-Host "  npm run dev"
Write-Host ""
Write-Host "The command center listens on http://127.0.0.1:3010."
Write-Host "The page calls that same origin. Next.js forwards /health and /api to 127.0.0.1:8000."
Write-Host "This script does not enable live trading."
