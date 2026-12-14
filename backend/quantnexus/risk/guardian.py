"""Fail-closed order gate.

If the guardian is missing, marked unavailable, misconfigured, or raises, the
order is rejected. A model confidence score is not an input.
"""

from datetime import timedelta
from decimal import Decimal

from quantnexus.mathlib.money import D
from quantnexus.risk.policy import (
    AccountState,
    OrderIntent,
    RiskDecision,
    RiskPolicy,
    policy_problems,
)

_DERIVATIVES = frozenset({"FUTURE", "OPTION", "FUT", "OPT"})


class RiskGuardian:
    def __init__(self, policy: RiskPolicy | None = None, available: bool = True) -> None:
        self.policy = policy or RiskPolicy()
        self.problems = tuple(policy_problems(self.policy))
        self.available = bool(available) and not self.problems
        self.kill_switch = False

    def trip_kill_switch(self) -> None:
        self.kill_switch = True

    def reset_kill_switch(self) -> None:
        """Manual reset. This does not enable live trading."""

        self.kill_switch = False

    def evaluate(self, intent: OrderIntent, account: AccountState) -> RiskDecision:
        if self.problems or not self.available:
            reasons = ["risk service unavailable", *self.problems]
            return RiskDecision(False, tuple(reasons))
        try:
            return self._evaluate(intent, account)
        except Exception:
            return RiskDecision(False, ("risk service unavailable",))

    def _evaluate(self, intent: OrderIntent, account: AccountState) -> RiskDecision:
        reasons: list[str] = []
        latch = False
        if self.kill_switch or account.kill_switch:
            return RiskDecision(False, ("kill switch is engaged",))
        increasing_intent = intent.side == "BUY"
        if account.circuit_breaker_latched and increasing_intent:
            return RiskDecision(False, ("circuit breaker is latched",), True)

        if not account.reconciliation_ok:
            reasons.append("reconciliation is unresolved")
        if intent.mode.lower() != "paper":
            reasons.append("live execution is disabled")
        if intent.instrument_type.upper() in _DERIVATIVES or not intent.instrument_tradable:
            reasons.append("instrument is outside the cash-equity universe")
        if intent.side not in {"BUY", "SELL"}:
            reasons.append("side is invalid")
        if isinstance(intent.quantity, bool) or not isinstance(intent.quantity, int) or intent.quantity <= 0:
            reasons.append("quantity must be a positive whole number")
        price = D(intent.limit_price)
        if price <= 0:
            reasons.append("limit price must be positive")
        if not intent.symbol.strip():
            reasons.append("symbol is required")

        if account.last_bar_at is None:
            reasons.append("market data is missing")
        else:
            age = account.as_of - account.last_bar_at
            if age < timedelta(0) or age.total_seconds() > self.policy.max_data_age_seconds:
                reasons.append("market data is stale")

        if account.equity <= 0 or account.cash < 0 or account.cash > account.equity:
            reasons.append("account state is inconsistent")

        increasing = intent.side == "BUY"
        if increasing:
            if account.daily_pnl is None or account.weekly_pnl is None:
                reasons.append("pnl window is unknown")
            elif account.equity > 0:
                if account.daily_pnl <= -(self.policy.daily_loss_limit * account.equity):
                    reasons.append("daily loss limit is breached")
                    latch = True
                if account.weekly_pnl <= -(self.policy.weekly_loss_limit * account.equity):
                    reasons.append("weekly loss limit is breached")
                    latch = True

        position = account.positions.get(intent.symbol)
        held = position.quantity if position is not None else 0
        if intent.side == "SELL" and intent.quantity > held:
            reasons.append("short sales are not allowed")

        if increasing and account.equity > 0 and isinstance(intent.quantity, int) and intent.quantity > 0:
            risk_per_share = D(intent.risk_per_share)
            if risk_per_share <= 0:
                reasons.append("risk per share must be positive")
            else:
                planned = (risk_per_share * Decimal(intent.quantity)) / account.equity
                if planned > self.policy.risk_per_trade:
                    reasons.append("risk per trade exceeds the limit")
                open_risk = D(account.open_planned_risk_fraction)
                if open_risk + planned > self.policy.max_aggregate_open_planned_risk:
                    reasons.append("aggregate open planned risk exceeds the limit")
            notional = price * Decimal(intent.quantity)
            if notional > account.cash:
                reasons.append("order would use leverage or more cash than is available")
            last_loss_qty = account.recent_loss_qty.get(intent.symbol)
            if last_loss_qty is not None and intent.quantity > last_loss_qty:
                reasons.append("martingale size increase is not allowed")
            if held > 0:
                if intent.mark_price is None:
                    reasons.append("mark is required before adding to a position")
                elif D(intent.mark_price) < position.average_cost:  # type: ignore[union-attr]
                    reasons.append("averaging down is not allowed")

        if reasons:
            return RiskDecision(False, tuple(reasons), latch)
        return RiskDecision(True, (), False)


def gate_order(guardian: RiskGuardian | None, intent: OrderIntent, account: AccountState) -> RiskDecision:
    """Broker entry point. Missing or raising guardians reject the order."""

    if guardian is None:
        return RiskDecision(False, ("risk service unavailable",))
    try:
        if not getattr(guardian, "available", False):
            return RiskDecision(False, ("risk service unavailable",))
        decision = guardian.evaluate(intent, account)
    except Exception:
        return RiskDecision(False, ("risk service unavailable",))
    if not isinstance(decision, RiskDecision):
        return RiskDecision(False, ("risk service unavailable",))
    return decision
