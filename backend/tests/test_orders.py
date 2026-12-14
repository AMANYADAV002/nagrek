from datetime import datetime, timezone
from decimal import Decimal

import pytest

from quantnexus.orders.paper import LIVE_BROKER_WIRED, PaperBroker
from quantnexus.orders.states import OrderState, OrderTransitionError
from quantnexus.risk.guardian import RiskGuardian
from tests.conftest import account, buy_intent, frozen_now


def test_live_broker_is_not_wired_and_live_orders_are_rejected():
    assert LIVE_BROKER_WIRED is False
    broker = PaperBroker(RiskGuardian(), clock=frozen_now)
    order = broker.submit(buy_intent(mode="live", idempotency_key="live-1"), account())
    assert order.state is OrderState.REJECTED
    assert order.history == ["CREATED", "VALIDATED", "REJECTED"]
    assert any("live" in reason for reason in order.rejection_reasons)


def test_paper_path_and_idempotency():
    broker = PaperBroker(RiskGuardian(), clock=frozen_now)
    first = broker.submit(buy_intent(), account())
    second = broker.submit(buy_intent(), account())
    assert first.id == second.id
    assert len(broker.orders()) == 1
    assert first.history == [
        "CREATED",
        "VALIDATED",
        "RISK_APPROVED",
        "SUBMITTED",
        "ACKNOWLEDGED",
    ]
    assert first.mode == "paper"


def test_invalid_quantity_never_reaches_risk_approval():
    broker = PaperBroker(RiskGuardian(), clock=frozen_now)
    order = broker.submit(buy_intent(quantity=0, idempotency_key="bad-qty"), account())
    assert order.history == ["CREATED", "REJECTED"]
    assert OrderState.RISK_APPROVED.value not in order.history


def test_partial_fills_overfill_and_duplicate_do_not_double_apply():
    broker = PaperBroker(RiskGuardian(), clock=frozen_now)
    order = broker.submit(buy_intent(quantity=10), account())
    when = datetime(2026, 6, 15, 4, 5, tzinfo=timezone.utc)
    broker.fill(order.id, 4, Decimal("100"), when)
    assert order.state is OrderState.PARTIALLY_FILLED
    assert order.filled_quantity == 4
    with pytest.raises(OrderTransitionError):
        broker.fill(order.id, 7, Decimal("100"), when)
    assert order.filled_quantity == 4
    assert order.state is OrderState.PARTIALLY_FILLED
    broker.submit(buy_intent(), account())
    assert order.filled_quantity == 4
    broker.fill(order.id, 6, Decimal("101"), when)
    assert order.state is OrderState.FILLED
    with pytest.raises(OrderTransitionError):
        broker.fill(order.id, 1, Decimal("101"), when)
    assert order.filled_quantity == 10


def test_full_fill_cancel_and_expire():
    broker = PaperBroker(RiskGuardian(), clock=frozen_now)
    when = datetime(2026, 6, 15, 4, 5, tzinfo=timezone.utc)
    full = broker.submit(buy_intent(idempotency_key="full"), account())
    broker.fill(full.id, 10, Decimal("100"), when)
    assert full.state is OrderState.FILLED
    assert OrderState.PARTIALLY_FILLED.value not in full.history
    with pytest.raises(OrderTransitionError):
        broker.cancel(full.id)
    assert full.state is OrderState.FILLED
    partial = broker.submit(buy_intent(idempotency_key="partial-cancel"), account())
    broker.fill(partial.id, 3, Decimal("100"), when)
    broker.cancel(partial.id)
    assert partial.state is OrderState.CANCELLED
    assert partial.filled_quantity == 3
    expiring = broker.submit(buy_intent(idempotency_key="expire"), account())
    broker.expire(expiring.id)
    assert expiring.state is OrderState.EXPIRED


def test_risk_rejection_is_not_submitted_and_a_raising_guardian_fails_closed():
    guardian = RiskGuardian()
    guardian.trip_kill_switch()
    broker = PaperBroker(guardian, clock=frozen_now)
    order = broker.submit(buy_intent(idempotency_key="killed"), account())
    assert order.state is OrderState.REJECTED
    assert "ACKNOWLEDGED" not in order.history
    assert "SUBMITTED" not in order.history

    class Boom:
        available = True

        def evaluate(self, intent, state):
            raise RuntimeError("down")

    failed = PaperBroker(Boom(), clock=frozen_now)
    rejected = failed.submit(buy_intent(idempotency_key="boom"), account())
    assert rejected.state is OrderState.REJECTED
    assert any("unavailable" in reason for reason in rejected.rejection_reasons)


def test_circuit_latch_survives_a_fresh_account():
    broker = PaperBroker(RiskGuardian(), clock=frozen_now)
    first = broker.submit(buy_intent(idempotency_key="loss"), account(daily_pnl=Decimal("-10000")))
    assert first.state is OrderState.REJECTED
    second = broker.submit(buy_intent(idempotency_key="later"), account())
    assert second.state is OrderState.REJECTED
    assert any("circuit breaker" in reason for reason in second.rejection_reasons)
