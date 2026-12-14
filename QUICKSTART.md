# Quickstart

Python 3.11 or newer and Node.js 20 or newer. Live trading stays off.

## Linux or macOS

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python -m pytest
QUANTNEXUS_LIVE_TRADING_ENABLED=false python -m uvicorn quantnexus.main:app --host 127.0.0.1 --port 8000
```

In another shell:

```bash
cd frontend
npm install
npm run dev
```

Open `http://127.0.0.1:3010`. The page calls that same origin. Next.js forwards `/health` and `/api` to `http://127.0.0.1:8000` on the machine running the command center. The browser does not need a separate call to port 8000.

Postgres, if you want it, is `docker compose up -d` from the repository root. Copy `backend/.env.example` to `backend/.env` and change the local database password. If Postgres is down, the API still serves and `/health` reports the database as unavailable. Tests do not need Postgres; they use SQLite.

## Windows

Run `scripts/start-quantnexus.ps1` in PowerShell. It checks Python, Node, and `backend/.env`. It prints the backend and frontend commands and sets `QUANTNEXUS_LIVE_TRADING_ENABLED` to `false` in the printed backend line. It does not enable live trading.

## Nagrek

The existing app at the repository root is separate. `pnpm install` and `pnpm dev` from the root still start Nagrek. QUANTNEXUS does not replace it.
