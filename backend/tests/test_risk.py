from datetime import timedelta
from decimal import Decimal

import pytest

from quantnexus.orders.paper import PaperBroker
from quantnexus.risk.guardian import RiskGuardian, gate_order
from quantnexus.risk.policy import (
    HARD_DAILY_LOSS,
    HARD_RISK_PER_TRADE,
    PositionSnap,
    RiskPolicy,
)
from tests.conftest import account, buy_intent


def test_default_policy_matches_hard_caps_and_approves_a_small_paper_order():
    guardian = RiskGuardian()
    assert guardian.policy.risk_per_trade == HARD_RISK_PER_TRADE
    assert guardian.policy.daily_loss_limit == HARD_DAILY_LOSS
    decision = guardian.evaluate(buy_intent(), account())
    assert decision.approved is True
    assert decision.reasons == ()


def test_limits_reject_orders():
    guardian = RiskGuardian()
    too_much = guardian.evaluate(buy_intent(quantity=251, risk_per_share=Decimal(10), limit_price=Decimal(10)), account())
    assert too_much.approved is False
    assert any("risk per trade" in reason for reason in too_much.reasons)
    exact = guardian.evaluate(
        buy_intent(quantity=250, risk_per_share=Decimal(10), limit_price=Decimal(10)),
        account(),
    )
    assert exact.approved is True
    daily = guardian.evaluate(buy_intent(), account(daily_pnl=Decimal("-10000")))
    assert daily.approved is False
    assert daily.latch_circuit_breaker is True
    almost = guardian.evaluate(buy_intent(), account(daily_pnl=Decimal("-9999")))
    assert almost.approved is True
    weekly = guardian.evaluate(buy_intent(), account(weekly_pnl=Decimal("-20000")))
    assert any("weekly" in reason for reason in weekly.reasons)
    aggregate = guardian.evaluate(
        buy_intent(quantity=100, risk_per_share=Decimal(20), limit_price=Decimal(100)),
        account(open_planned_risk_fraction=Decimal("0.009")),
    )
    assert any("aggregate" in reason for reason in aggregate.reasons)
    leveraged = guardian.evaluate(buy_intent(quantity=20000, limit_price=Decimal(100)), account())
    assert any("leverage" in reason for reason in leveraged.reasons)


def test_behavioural_and_data_rules():
    guardian = RiskGuardian()
    same_size = guardian.evaluate(buy_intent(quantity=10), account(recent_loss_qty={"RELIANCE": 10}))
    assert same_size.approved is True
    larger = guardian.evaluate(buy_intent(quantity=11), account(recent_loss_qty={"RELIANCE": 10}))
    assert any("martingale" in reason for reason in larger.reasons)
    losing = account(
        positions={"RELIANCE": PositionSnap(10, Decimal(100))},
    )
    down = guardian.evaluate(buy_intent(mark_price=Decimal(99)), losing)
    assert any("averaging down" in reason for reason in down.reasons)
    up = guardian.evaluate(buy_intent(mark_price=Decimal(101)), losing)
    assert up.approved is True
    missing_mark = guardian.evaluate(buy_intent(mark_price=None), losing)
    assert any("mark is required" in reason for reason in missing_mark.reasons)
    stale = account(last_bar_at=account().as_of - timedelta(seconds=181))
    assert any("stale" in reason for reason in guardian.evaluate(buy_intent(), stale).reasons)
    assert any("missing" in reason for reason in guardian.evaluate(buy_intent(), account(last_bar_at=None)).reasons)
    unresolved = guardian.evaluate(buy_intent(), account(reconciliation_ok=False))
    assert any("reconciliation" in reason for reason in unresolved.reasons)
    future = guardian.evaluate(buy_intent(instrument_type="FUTURE"), account())
    assert future.approved is False


def test_loss_limit_blocks_buys_and_allows_a_reducing_sell():
    guardian = RiskGuardian()
    hurt = account(
        daily_pnl=Decimal("-10000"),
        positions={"RELIANCE": PositionSnap(10, Decimal(100))},
    )
    assert guardian.evaluate(buy_intent(), hurt).approved is False
    sale = guardian.evaluate(buy_intent(side="SELL", quantity=4), hurt)
    assert sale.approved is True
    stale = account(
        daily_pnl=Decimal("-10000"),
        last_bar_at=None,
        positions={"RELIANCE": PositionSnap(10, Decimal(100))},
    )
    assert guardian.evaluate(buy_intent(side="SELL", quantity=4), stale).approved is False


def test_kill_switch_circuit_breaker_and_unavailable_service():
    guardian = RiskGuardian()
    guardian.trip_kill_switch()
    assert guardian.evaluate(buy_intent(), account()).reasons == ("kill switch is engaged",)
    guardian.reset_kill_switch()
    latched = guardian.evaluate(buy_intent(), account(circuit_breaker_latched=True))
    assert latched.approved is False
    assert gate_order(None, buy_intent(), account()).reasons == ("risk service unavailable",)

    class Boom:
        available = True

        def evaluate(self, intent, state):
            raise RuntimeError("storage down")

    assert gate_order(Boom(), buy_intent(), account()).reasons == ("risk service unavailable",)
    offline = RiskGuardian(available=False)
    assert offline.evaluate(buy_intent(), account()).approved is False
    assert "risk service unavailable" in offline.evaluate(buy_intent(), account()).reasons


def test_looser_policy_fails_closed_and_unknown_pnl_blocks_buys():
    loose = RiskGuardian(RiskPolicy(risk_per_trade=Decimal("0.05")))
    assert loose.available is False
    decision = loose.evaluate(buy_intent(), account())
    assert decision.approved is False
    assert "risk service unavailable" in decision.reasons
    tight = RiskGuardian(RiskPolicy(risk_per_trade=Decimal("0.001")))
    planned = tight.evaluate(
        buy_intent(quantity=200, risk_per_share=Decimal(10), limit_price=Decimal(10)),
        account(),
    )
    assert planned.approved is False
    unknown = RiskGuardian().evaluate(buy_intent(), account(daily_pnl=None))
    assert any("unknown" in reason for reason in unknown.reasons)


def test_broker_rejects_when_guardian_is_missing():
    broker = PaperBroker(None)
    order = broker.submit(buy_intent(), account())
    assert order.state.value == "REJECTED"
    assert "SUBMITTED" not in order.history
    assert any("unavailable" in reason for reason in order.rejection_reasons)


def test_short_sale_is_rejected():
    decision = RiskGuardian().evaluate(buy_intent(side="SELL", quantity=1), account())
    assert any("short" in reason for reason in decision.reasons)
    assert decision.approved is False
