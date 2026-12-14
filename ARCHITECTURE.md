# Architecture

Risk Guardian is the highest authority on whether a paper order may proceed. A strategy, a model score, or a confident forecast cannot bypass it. If the guardian is absent, marked unavailable, misconfigured above the hard caps, or raises, the paper broker rejects the order and does not submit it.

```text
data (offline, local files)
  -> features (point-in-time)
  -> strategies (signals only)
  -> cost schedule (effective-dated, or fail closed)
  -> Risk Guardian
  -> paper broker state machine
  -> ledger (Decimal cash, average cost, reconciliation)
  -> audit
```

Live mode never leaves the broker. `LIVE_BROKER_WIRED` is a code constant set to false. The environment flag defaults to false and is not sufficient to create a live order.

## Layout

- `backend/quantnexus/mathlib` — definitions and Decimal implementations.
- `backend/quantnexus/risk` — policy caps and the guardian.
- `backend/quantnexus/orders` — states and the paper broker.
- `backend/quantnexus/costs` — schedule selection and the after-cost judgement. Fixture rates live in a separate module and are not loaded by `/api/costs`.
- `backend/quantnexus/strategies` — registry, three long-only rules, synthetic bars, and the runner. The runner refuses unlabeled bars and fills at the next bar's open from the supplied series. It does not invent a mark for an open position. It does not call Risk Guardian.
- `backend/quantnexus/backtest` — event-driven path. Each decision sees only bars up to that close. The next open is the fill, and only after the guardian approves. Costs use the supplied schedule. Promotion is never set.
- `backend/quantnexus/regime` — slope, realized volatility, and optional breadth. Unknown assessments abstain. This is not a fitted model.
- `backend/quantnexus/research` — length-capped txt, md, and csv concept records, plus chronological splits and walk-forward folds that do not score the test window.
- `backend/quantnexus/portfolio` — cash, positions, average cost, and replay reconciliation.
- `backend/quantnexus/data` — provider protocol and an offline store. The offline module does not import a network client.
- `backend/quantnexus/features` — slices that stop at time t.
- `backend/quantnexus/instruments` — NSE/BSE equity, index, and ETF only.
- `backend/quantnexus/models.py` and `backend/alembic` — tables and the initial migration. Order rows have a check constraint that mode is `paper`.
- `backend/quantnexus/api` — FastAPI. Regime is `unknown` until a live feed exists, which this build does not have.
- `frontend` — Next.js command center on port 3010.

The ledger records fills it is given. Averaging down is refused by the guardian before an order is approved. Accounting can still represent two buys at different prices if a test applies them directly, so the identity can be checked on its own.

PnL windows on the HTTP path are cumulative realized results since the ledger was opened. They do not yet roll at the cash-session boundary. Using one cumulative figure against both the daily and weekly caps is stricter than a resetting window. It is not a broker mark-to-market.

Kelly output is research-only. `orders_authorized` is always false, and the suggested fraction cannot exceed 0.25% of equity or half-Kelly.
