# QUANTNEXUS

Personal quantitative research, portfolio accounting, and paper trading for Indian cash equities (NSE and BSE equities, indices, and ETFs). This milestone is a local, open-source foundation. It does not promise profits, and it does not trade with a broker.

The Nagrek food-matching app that already lived in this repository is unchanged, apart from ignore rules and a TypeScript exclude so the new `frontend/` app is not compiled by the root Next.js project. Run Nagrek from the repository root with `pnpm dev` as before.

## What works

- Env-based settings. `QUANTNEXUS_LIVE_TRADING_ENABLED` defaults to false. There is no live broker adapter (`LIVE_BROKER_WIRED` is false in code). A live order is rejected.
- Decimal financial math: returns, CAGR, volatility, ATR, ROC, relative strength, RSI (including a zero-loss edge), Bollinger, VWAP, point-in-time z-score, Sharpe, Sortino, max drawdown, profit factor, expectancy, capped fractional Kelly (research only), and whole-share position size with liquidity, concentration, and cash caps.
- Risk Guardian with hard defaults: 0.25% per trade, 1% daily loss, 2% weekly loss, 1% aggregate open planned risk, no leverage, no martingale, no averaging down, no stale data, no trading through an unresolved reconciliation, and a kill switch. If the guardian is missing or raises, the order is rejected.
- Paper order state machine with idempotency keys, partial fills, and rejection.
- Effective-dated cost engine. No statutory rates are built in. A gross-positive sample that is not positive after costs is rejected. The judgement never sets a profit claim.
- Three specified long-only strategies (SMA trend, RSI mean reversion, Donchian breakout) that run only on a labeled synthetic OHLCV fixture.
- An event-driven backtest of those strategies on the same fixture. It uses the cost engine and Risk Guardian. A rejected order is not filled. If the guardian is unavailable, the run fails closed. Same fixture and seed repeat the same fills and net P&L. A gross-positive, net-non-positive sample is recorded as rejected and is not promoted.
- Chronological train, validation, and test splits, with no shuffle. Walk-forward scores parameters on the train window only. A sample that is too small is `INCONCLUSIVE`.
- A rules regime label from trend slope, realized volatility, and breadth when supplied. It is not a trained model. Empty or short input is `unknown` with low confidence, and the strategy engine abstains.
- FastAPI: health, regime (`unknown`, no index levels), risk, strategies, one labeled synthetic backtest, orders, portfolio, offline data, costs, audit, settings.
- SQLAlchemy models and an Alembic migration. Tests use SQLite. Postgres is described in `docker-compose.yml` and was not started in this environment.
- Next.js command center. Pages show API fields or an explicit empty or unavailable state.
- `scripts/start-quantnexus.sh` and `scripts/start-quantnexus.ps1` start the API and the command center and print `http://127.0.0.1:3010`. They keep live trading off.

## Fixture-only

- Strategy samples and the optional chart series are synthetic. They are labeled and are not market data.
- Charge numbers under `backend/quantnexus/costs/fixture_rates.py` are arbitrary test inputs. The API cost endpoint loads no schedule.
- A fresh API has no ledger, no orders, and no bars. Zeros are not invented for performance. Portfolio `performance` is null.

## Not built

Live broker execution, paid data, a holiday calendar, rolling daily and weekly PnL windows, neural models, GPU training, and PDF ingestion. See `TODO.md`.

## Start

See `QUICKSTART.md`. Backend tests: `cd backend && python -m pytest`.
