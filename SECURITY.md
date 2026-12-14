# Security

Broker credentials do not belong in code, logs, prompts, git, or this repository. This build has no broker client and no field for an API key.

`docker-compose.yml` and `backend/.env.example` contain a local Postgres password, `quantnexus_local_dev_only`. It is a development default for a database bound to 127.0.0.1. Change it before any shared use. Do not reuse it anywhere else.

`/health` and `/api/settings` return the database dialect and a null password. They do not return the URL. Audit payloads pass through a redaction step for keys that look like passwords, secrets, tokens, credentials, or API keys.

The HTTP API accepts paper orders only. Live mode is rejected by the broker even if `QUANTNEXUS_LIVE_TRADING_ENABLED` is set. CORS allows the local command center origins from settings, not a wildcard.

Research ingestion stores short concept records only. It does not accept PDF in this milestone, and it refuses a concept over 400 characters instead of truncating a long text into the database.

The kill switch is process-local in this milestone. Restarting the API clears an in-memory latch unless `QUANTNEXUS_KILL_SWITCH=true` is set in the environment.
