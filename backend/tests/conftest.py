from datetime import datetime, timezone
from decimal import Decimal

from quantnexus.risk.policy import AccountState, OrderIntent


def frozen_now() -> datetime:
    return datetime(2026, 6, 15, 4, 0, tzinfo=timezone.utc)


def account(**overrides) -> AccountState:
    now = frozen_now()
    state = AccountState(
        equity=Decimal("1000000"),
        cash=Decimal("1000000"),
        daily_pnl=Decimal("0"),
        weekly_pnl=Decimal("0"),
        open_planned_risk_fraction=Decimal("0"),
        reconciliation_ok=True,
        kill_switch=False,
        last_bar_at=now,
        as_of=now,
        circuit_breaker_latched=False,
    )
    for key, value in overrides.items():
        setattr(state, key, value)
    return state


def buy_intent(**overrides) -> OrderIntent:
    payload = dict(
        symbol="RELIANCE",
        side="BUY",
        quantity=10,
        limit_price=Decimal("100"),
        risk_per_share=Decimal("1"),
        mode="paper",
        idempotency_key="order-1",
        mark_price=Decimal("100"),
        instrument_tradable=True,
        instrument_type="EQUITY",
    )
    payload.update(overrides)
    return OrderIntent(**payload)
