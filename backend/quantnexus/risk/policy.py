"""Hard risk limits for the initial cash-equity deployment.

Configured values may be tighter than these caps. A looser value makes the
guardian unavailable and every order is rejected.
"""

from dataclasses import dataclass, field
from datetime import datetime
from decimal import Decimal

HARD_RISK_PER_TRADE = Decimal("0.0025")
HARD_DAILY_LOSS = Decimal("0.01")
HARD_WEEKLY_LOSS = Decimal("0.02")
HARD_AGGREGATE_OPEN_RISK = Decimal("0.01")


@dataclass(frozen=True)
class RiskPolicy:
    risk_per_trade: Decimal = HARD_RISK_PER_TRADE
    daily_loss_limit: Decimal = HARD_DAILY_LOSS
    weekly_loss_limit: Decimal = HARD_WEEKLY_LOSS
    max_aggregate_open_planned_risk: Decimal = HARD_AGGREGATE_OPEN_RISK
    max_data_age_seconds: int = 180
    allow_leverage: bool = False
    allow_short: bool = False
    allow_martingale: bool = False
    allow_averaging_down: bool = False


def policy_problems(policy: RiskPolicy) -> list[str]:
    problems: list[str] = []
    if policy.risk_per_trade <= 0 or policy.risk_per_trade > HARD_RISK_PER_TRADE:
        problems.append("risk_per_trade exceeds the hard cap or is not positive")
    if policy.daily_loss_limit <= 0 or policy.daily_loss_limit > HARD_DAILY_LOSS:
        problems.append("daily_loss_limit exceeds the hard cap or is not positive")
    if policy.weekly_loss_limit <= 0 or policy.weekly_loss_limit > HARD_WEEKLY_LOSS:
        problems.append("weekly_loss_limit exceeds the hard cap or is not positive")
    if policy.daily_loss_limit > policy.weekly_loss_limit:
        problems.append("daily_loss_limit is wider than weekly_loss_limit")
    if (
        policy.max_aggregate_open_planned_risk <= 0
        or policy.max_aggregate_open_planned_risk > HARD_AGGREGATE_OPEN_RISK
    ):
        problems.append("max_aggregate_open_planned_risk exceeds the hard cap or is not positive")
    if policy.max_data_age_seconds <= 0:
        problems.append("stale-data window is invalid")
    if (
        policy.allow_leverage
        or policy.allow_short
        or policy.allow_martingale
        or policy.allow_averaging_down
    ):
        problems.append("a forbidden permission is enabled")
    return problems


@dataclass(frozen=True)
class PositionSnap:
    quantity: int
    average_cost: Decimal


@dataclass
class AccountState:
    equity: Decimal
    cash: Decimal
    daily_pnl: Decimal | None
    weekly_pnl: Decimal | None
    open_planned_risk_fraction: Decimal
    reconciliation_ok: bool
    kill_switch: bool
    last_bar_at: datetime | None
    as_of: datetime
    positions: dict[str, PositionSnap] = field(default_factory=dict)
    recent_loss_qty: dict[str, int] = field(default_factory=dict)
    circuit_breaker_latched: bool = False


@dataclass(frozen=True)
class OrderIntent:
    symbol: str
    side: str
    quantity: int
    limit_price: Decimal
    risk_per_share: Decimal
    mode: str
    idempotency_key: str
    mark_price: Decimal | None = None
    instrument_tradable: bool = True
    instrument_type: str = "EQUITY"


@dataclass(frozen=True)
class RiskDecision:
    approved: bool
    reasons: tuple[str, ...]
    latch_circuit_breaker: bool = False
