from datetime import date
from decimal import Decimal

import pytest

from quantnexus.costs.fixture_rates import fixture_schedule
from quantnexus.strategies.base import Bar, Signal, StrategyMetadata
from quantnexus.strategies.fixtures import synthetic_research_bars
from quantnexus.strategies.registry import default_registry
from quantnexus.strategies.runner import run_strategy


class Scripted:
    def __init__(self, signals: list[Signal]) -> None:
        self.metadata = StrategyMetadata(
            name="scripted",
            source="test",
            hypothesis="A scripted sample for the cost path.",
            rules="Enter and exit on the supplied bars.",
            status="specified",
            validation="unvalidated",
            parameters={},
        )
        self._signals = signals

    def generate(self, bars):
        return list(self._signals)


def _bar(day: int, open_: str, close: str) -> Bar:
    return Bar(
        trade_date=date(2024, 1, day),
        open=Decimal(open_),
        high=Decimal(max(Decimal(open_), Decimal(close))) + Decimal(1),
        low=Decimal(min(Decimal(open_), Decimal(close))) - Decimal(1),
        close=Decimal(close),
        volume=1000,
        synthetic=True,
    )


def test_registry_runs_are_reproducible_and_do_not_claim_profit():
    bars = synthetic_research_bars()
    assert all(bar.synthetic for bar in bars)
    registry = default_registry()
    names = [item.name for item in registry.list()]
    assert names == ["sma_trend_long", "rsi_mean_reversion_long", "donchian_breakout_long"]
    runs_with_costs = 0
    for meta in registry.list():
        assert meta.status == "specified"
        assert meta.validation == "unvalidated"
        assert meta.hypothesis and meta.rules and meta.source
        strategy = registry.get(meta.name)
        first = run_strategy(strategy, bars, fixture_schedule())
        second = run_strategy(strategy, bars, fixture_schedule())
        assert first.signals == second.signals
        assert first.gross_pnl == second.gross_pnl
        assert first.net_pnl == second.net_pnl
        assert first.net_pnl == first.gross_pnl - first.costs
        assert first.profit_claim is False
        assert first.synthetic is True
        assert first.fixture_rates is True
        assert first.unrealized_pnl is None
        assert "not evidence of profitability" in first.note.lower()
        assert first.disposition in {
            "inconclusive",
            "rejected_unprofitable_net",
            "observed_net_negative",
            "observed_net_positive",
        }
        if first.fills:
            assert first.costs > 0
            runs_with_costs += 1
    assert runs_with_costs >= 1


def test_costs_turn_a_gross_positive_sample_into_a_rejection():
    bars = [
        _bar(2, "100", "100"),
        _bar(3, "100", "100"),
        _bar(4, "101", "101"),
        _bar(5, "101", "101"),
    ]
    strategy = Scripted(
        [Signal(0, "ENTER_LONG", "script"), Signal(2, "EXIT_LONG", "script")]
    )
    result = run_strategy(strategy, bars, fixture_schedule())
    assert result.gross_pnl == Decimal(1)
    assert result.costs > result.gross_pnl
    assert result.net_pnl < 0
    assert result.disposition == "rejected_unprofitable_net"
    assert result.profit_claim is False
    assert len(result.fills) == 2


def test_unlabeled_bars_are_refused():
    bars = synthetic_research_bars()
    unlabeled = [
        Bar(
            trade_date=bar.trade_date,
            open=bar.open,
            high=bar.high,
            low=bar.low,
            close=bar.close,
            volume=bar.volume,
            synthetic=False,
        )
        for bar in bars
    ]
    with pytest.raises(ValueError, match="unlabeled"):
        run_strategy(default_registry().get("sma_trend_long"), unlabeled, fixture_schedule())
