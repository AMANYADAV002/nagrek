# Quickstart

Python 3.11 or newer and Node.js 20 or newer. Live trading stays off.

## Linux or macOS

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python -m pytest
cd ../frontend
npm install
cd ..
scripts/start-quantnexus.sh
```

The script starts the API and the command center on this computer and prints one address: `http://127.0.0.1:3010`. Open that. The page calls that same server. Next.js rewrites `/health` and `/api` to the API. Do not open another port.

Postgres, if you want it, is `docker compose up -d` from the repository root. Copy `backend/.env.example` to `backend/.env` and change the local database password. If Postgres is down, the API still serves and `/health` reports the database as unavailable. Tests do not need Postgres; they use SQLite.

## Windows

Run `scripts/start-quantnexus.ps1` in PowerShell. It checks Python, Node, and `backend/.env`, starts the API and the command center, and prints `http://127.0.0.1:3010`. It does not enable live trading.

## Nagrek

The existing app at the repository root is separate. `pnpm install` and `pnpm dev` from the root still start Nagrek. QUANTNEXUS does not replace it.
