# Changelog

## 0.1.0 — 2026-12-14

Foundation for QUANTNEXUS on the existing repository. Nagrek at the repository root is preserved.

Added the Decimal math library, Risk Guardian, paper order state machine, effective-dated cost engine, three specified strategies on a synthetic fixture, FastAPI, SQLAlchemy models, an Alembic migration, an offline data provider, point-in-time helpers, a cash ledger, short-note ingestion, the Next.js command center, Docker Compose for local Postgres, and `scripts/start-quantnexus.ps1`.

Live broker execution is not included. Strategy samples are not claimed as profitable. Postgres and Docker were not executed in the environment that produced this change. Tests ran on SQLite.

## 0.1.2 — 2026-12-14

Added an event-driven backtester on the labeled synthetic fixture. It applies the cost engine and Risk Guardian, drops rejected orders, and fails closed when the guardian is unavailable. The same fixture and seed repeat the same Decimal fills and net P&L. A sample that is positive before costs and not positive after them is recorded as rejected and is not promoted.

Added chronological train, validation, and test splits with no shuffle, and walk-forward folds that score parameters on the train window only. A sample that is too small is `INCONCLUSIVE`.

Added a rules regime classifier using trend slope, realized volatility, and breadth when it is supplied. Empty or short input is `unknown` with low confidence, and the strategy engine abstains. The market regime endpoint is still `unknown` and still has no index levels.

The command center strategy, risk, and command pages read the synthetic backtest payload and show `SIMULATION / SYNTHETIC`. Live P&L stays null.

## 0.1.1 — 2026-12-14

Pinned the command center to Next.js 16.5.1 and PostCSS 8.5.35 after npm audit confirmed advisories in Next.js 16.4.0. The production build completed. Backend pytest was run again: 46 passed. Offline data, the instrument master, point-in-time features, the Decimal ledger, and txt/md/csv ingestion were already on this branch and stayed green.
