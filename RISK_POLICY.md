# Risk policy

These are the hard caps for the initial cash-equity deployment. Configuration may tighten them. A looser value makes Risk Guardian unavailable, and every order is rejected.

| Control | Hard cap |
| --- | --- |
| Risk per trade | 0.25% of equity |
| Daily loss | 1% of equity |
| Weekly loss | 2% of equity |
| Aggregate open planned risk | 1% of equity |
| Leverage | not allowed |
| Short sales | not allowed |
| Martingale size increase | not allowed |
| Averaging down | not allowed |
| Stale or missing bars | not allowed |
| Unresolved or missing reconciliation | not allowed |
| Kill switch | blocks every order until a confirmed manual reset |

A reducing sell can pass a daily or weekly loss breach and a latched circuit breaker, so inventory is not trapped by the loss limit. It still fails when the kill switch is on, reconciliation is unresolved, data is stale, or the sell would open a short.

The kill switch reset requires the exact confirmation string `RESET_KILL_SWITCH`. Reset does not enable live trading.

Planned risk for a buy is `risk_per_share * quantity / equity`. The per-trade check uses a greater-than comparison, so a planned fraction equal to the cap is allowed and any larger fraction is rejected.

Position size, when used, is `floor(equity * risk_fraction / risk_per_share)` in whole shares, then the minimum of that quantity, a participation cap on observed bar volume, a concentration cap on notional, and cash. A requested risk fraction above 0.25% returns zero shares.

Fractional Kelly is not an input to the guardian.

No order is sent because a model is confident. There is no confidence field on the order path.
