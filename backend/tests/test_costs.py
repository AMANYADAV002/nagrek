from datetime import date
from decimal import Decimal

import pytest

from quantnexus.costs.engine import (
    AmbiguousRates,
    ChargeSchedule,
    RatesNotConfigured,
    cost_of_fill,
    judge_after_costs,
    net_of_costs,
    select_schedule,
)
from quantnexus.costs.fixture_rates import FIXTURE_SOURCE_NOTE, fixture_schedule


def _schedule(**overrides) -> ChargeSchedule:
    payload = dict(
        schedule_id="unit",
        effective_from=date(2024, 1, 1),
        effective_to=date(2024, 6, 30),
        source_note="FIXTURE arithmetic, not a statute",
        brokerage_rate=Decimal("0.001"),
        stt_rate=Decimal("0.002"),
        exchange_rate=Decimal("0.005"),
        sebi_rate=Decimal("0.001"),
        stamp_rate=Decimal("0.004"),
        gst_rate=Decimal("0.10"),
        spread_rate=Decimal("0.002"),
        slippage_rate=Decimal("0.003"),
        dp_flat=Decimal("1"),
        gst_base=("brokerage", "exchange", "sebi"),
        stt_sides=("SELL",),
        stamp_sides=("BUY",),
        dp_sides=("SELL",),
        is_fixture=True,
    )
    payload.update(overrides)
    return ChargeSchedule(**payload)


def test_buy_cost_matches_hand_arithmetic():
    breakdown = cost_of_fill(_schedule(effective_to=None), side="BUY", quantity=2, price=Decimal(100))
    assert breakdown.brokerage == Decimal("0.2")
    assert breakdown.stt == Decimal(0)
    assert breakdown.exchange == Decimal(1)
    assert breakdown.sebi == Decimal("0.2")
    assert breakdown.stamp == Decimal("0.8")
    assert breakdown.gst == Decimal("0.14")
    assert breakdown.dp == Decimal(0)
    assert breakdown.spread == Decimal("0.4")
    assert breakdown.slippage == Decimal("0.6")
    assert breakdown.total == Decimal("3.34")
    assert breakdown.fixture is True


def test_schedule_selection_and_missing_rates_fail_closed():
    early = _schedule()
    later = _schedule(
        schedule_id="later",
        effective_from=date(2024, 7, 1),
        effective_to=None,
    )
    assert select_schedule([early, later], date(2024, 6, 30)).schedule_id == "unit"
    assert select_schedule([early, later], date(2024, 7, 1)).schedule_id == "later"
    with pytest.raises(RatesNotConfigured):
        select_schedule([early, later], date(2023, 12, 31))
    with pytest.raises(AmbiguousRates):
        select_schedule([early, _schedule(schedule_id="overlap")], date(2024, 3, 1))
    with pytest.raises(RatesNotConfigured):
        select_schedule([], date(2024, 3, 1))
    with pytest.raises(ValueError):
        _schedule(source_note="  ")


def test_gross_winner_that_is_net_unprofitable_is_rejected_without_a_profit_claim():
    assert net_of_costs(Decimal(10), Decimal(3)) == Decimal(7)
    eaten = judge_after_costs(Decimal(10), Decimal(-1), sample_size=500)
    assert eaten.disposition == "rejected_unprofitable_net"
    assert eaten.profit_claim is False
    zero_net = judge_after_costs(Decimal(10), Decimal(0), sample_size=500)
    assert zero_net.disposition == "rejected_unprofitable_net"
    small = judge_after_costs(Decimal(10), Decimal(4), sample_size=3)
    assert small.disposition == "inconclusive"
    assert small.profit_claim is False
    large = judge_after_costs(Decimal(10), Decimal(4), sample_size=10_000, min_samples=30)
    assert large.disposition == "observed_net_positive"
    assert large.profit_claim is False


def test_fixture_schedule_is_labeled_and_not_presented_as_law():
    schedule = fixture_schedule()
    assert schedule.is_fixture is True
    assert "Not statutory" in FIXTURE_SOURCE_NOTE
    assert schedule.source_note == FIXTURE_SOURCE_NOTE
