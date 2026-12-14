#!/usr/bin/env bash
# Start the QUANTNEXUS API and command center on this computer.
# This script does not enable live trading and does not place orders.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export QUANTNEXUS_LIVE_TRADING_ENABLED=false
LOG_DIR="${TMPDIR:-/tmp}/quantnexus"
mkdir -p "$LOG_DIR"

if [[ -x "$ROOT/backend/.venv/bin/python" ]]; then
  PY="$ROOT/backend/.venv/bin/python"
elif command -v python3 >/dev/null 2>&1; then
  PY=python3
elif command -v python >/dev/null 2>&1; then
  PY=python
else
  echo "Python was not found on PATH. Install Python 3.11 or newer." >&2
  exit 1
fi

if ! "$PY" -c 'import sys; raise SystemExit(0 if sys.version_info >= (3, 11) else 1)'; then
  echo "Python is older than 3.11. QUANTNEXUS expects Python 3.11 or newer." >&2
  exit 1
fi

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js was not found on PATH. Install a current Node.js LTS." >&2
  exit 1
fi

if [[ ! -d "$ROOT/frontend/node_modules/next" ]]; then
  echo "frontend dependencies are missing. From frontend, run npm install, then run this script again." >&2
  exit 1
fi

if curl -sf -o /dev/null --max-time 1 http://127.0.0.1:8000/health \
  || curl -sf -o /dev/null --max-time 1 http://127.0.0.1:3010/; then
  echo "Port 8000 or 3010 is already in use. Stop that process, then run this script again." >&2
  exit 1
fi

(
  cd "$ROOT/backend"
  setsid nohup "$PY" -m uvicorn quantnexus.main:app --host 127.0.0.1 --port 8000 \
    >>"$LOG_DIR/api.log" 2>&1 </dev/null &
)

api_ready=0
for _ in {1..40}; do
  if curl -sf -o /dev/null --max-time 1 http://127.0.0.1:8000/health; then
    api_ready=1
    break
  fi
  sleep 0.25
done
if [[ "$api_ready" -ne 1 ]]; then
  echo "The API did not become ready. The command center was not started." >&2
  echo "Log: $LOG_DIR/api.log" >&2
  exit 1
fi

(
  cd "$ROOT/frontend"
  npm run build
)

(
  cd "$ROOT/frontend"
  setsid nohup ./node_modules/.bin/next start -H 127.0.0.1 -p 3010 \
    >>"$LOG_DIR/web.log" 2>&1 </dev/null &
)

web_ready=0
for _ in {1..40}; do
  if curl -sf -o /dev/null --max-time 1 http://127.0.0.1:3010/health; then
    web_ready=1
    break
  fi
  sleep 0.25
done
if [[ "$web_ready" -ne 1 ]]; then
  echo "The command center did not become ready." >&2
  echo "Log: $LOG_DIR/web.log" >&2
  exit 1
fi

echo "http://127.0.0.1:3010"
