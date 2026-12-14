from datetime import date, timedelta
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient

from quantnexus.api.app import create_app
from quantnexus.backtest.engine import run_backtest
from quantnexus.config import Settings, reset_settings_cache
from quantnexus.costs.fixture_rates import fixture_schedule
from quantnexus.risk.guardian import RiskGuardian
from quantnexus.risk.policy import RiskPolicy
from quantnexus.strategies.base import Bar, Signal, StrategyMetadata
from quantnexus.strategies.fixtures import FIXTURE_SEED, SIMULATION_LABEL, synthetic_research_bars
from quantnexus.strategies.registry import default_registry


class Scripted:
    def __init__(self, signals: list[Signal]) -> None:
        self.metadata = StrategyMetadata(
            name="scripted_probe",
            source="test",
            hypothesis="A probe for the backtester. Not a registered strategy.",
            rules="Emit the supplied signal when that bar is the last bar known.",
            status="specified",
            validation="unvalidated",
            parameters={},
        )
        self._signals = signals

    def generate(self, bars):
        last = len(bars) - 1
        return [signal for signal in self._signals if signal.bar_index == last]


class RaisingGuardian:
    available = True

    def evaluate(self, intent, account):
        raise RuntimeError("risk service is down")


def _bars(closes: list[Decimal]) -> list[Bar]:
    start = date(2024, 1, 2)
    bars: list[Bar] = []
    previous = closes[0]
    for index, close in enumerate(closes):
        open_ = close if index == 0 else previous
        bars.append(
            Bar(
                trade_date=start + timedelta(days=index),
                open=open_,
                high=max(open_, close) + Decimal("1"),
                low=min(open_, close) - Decimal("1"),
                close=close,
                volume=100000,
                synthetic=True,
                symbol="SYNTHETIC",
            )
        )
        previous = close
    return bars


def _round_trip_bars() -> list[Bar]:
    closes = [Decimal("100")] * 26 + [Decimal("101"), Decimal("101")]
    return _bars(closes)


def _round_trip_signals() -> list[Signal]:
    return [
        Signal(24, "ENTER_LONG", "probe entry"),
        Signal(26, "EXIT_LONG", "probe exit"),
    ]


def test_same_fixture_and_seed_reproduce_fills_and_net_pnl():
    bars = synthetic_research_bars(seed=FIXTURE_SEED)
    assert bars == synthetic_research_bars()
    assert synthetic_research_bars(1) == synthetic_research_bars(1)
    assert synthetic_research_bars(1) != synthetic_research_bars(2)
    assert all(bar.synthetic for bar in synthetic_research_bars(1))
    strategy = default_registry().get("sma_trend_long")
    schedule = fixture_schedule()
    first = run_backtest(strategy, bars, schedule, RiskGuardian(), seed=FIXTURE_SEED)
    second = run_backtest(strategy, synthetic_research_bars(FIXTURE_SEED), schedule, RiskGuardian(), seed=FIXTURE_SEED)
    assert first.fills == second.fills
    assert first.fills
    assert first.net_pnl == second.net_pnl
    assert isinstance(first.net_pnl, Decimal)
    assert first.net_pnl == first.gross_pnl - first.costs
    assert first.label == SIMULATION_LABEL
    assert first.profit_claim is False
    assert first.promoted is False


def test_risk_rejection_does_not_fill():
    result = run_backtest(
        Scripted(_round_trip_signals()),
        _round_trip_bars(),
        fixture_schedule(),
        RiskGuardian(),
        seed=FIXTURE_SEED,
        quantity=3000,
        risk_per_share=Decimal("1"),
    )
    assert result.fills == ()
    assert result.rejected_orders
    assert result.fail_closed is False
    assert result.promoted is False
    assert result.net_pnl == Decimal(0)
    assert any("risk per trade exceeds the limit" in reason for reason in result.rejected_orders[0].reasons)


def test_unavailable_risk_service_fails_closed():
    bars = _round_trip_bars()
    signals = _round_trip_signals()
    schedule = fixture_schedule()
    approved = run_backtest(Scripted(signals), bars, schedule, RiskGuardian(), seed=4)
    assert approved.fills
    for guardian in (None, RiskGuardian(available=False), RiskGuardian(RiskPolicy(risk_per_trade=Decimal("0.01"))), RaisingGuardian()):
        result = run_backtest(Scripted(signals), bars, schedule, guardian, seed=4)
        assert result.fills == ()
        assert result.fail_closed is True
        assert result.promoted is False
        assert result.disposition == "risk_unavailable"
        assert result.net_pnl == Decimal(0)
        assert result.profit_claim is False


def test_gross_profit_net_loss_is_rejected_not_promoted():
    result = run_backtest(
        Scripted(_round_trip_signals()),
        _round_trip_bars(),
        fixture_schedule(),
        RiskGuardian(),
        seed=FIXTURE_SEED,
    )
    assert result.gross_pnl > 0
    assert result.net_pnl <= 0
    assert result.disposition == "rejected_unprofitable_net"
    assert result.promotion == "rejected"
    assert result.promoted is False
    assert result.profit_claim is False
    assert len(result.fills) == 2
    assert isinstance(result.net_pnl, Decimal)


def test_unknown_regime_abstains_and_does_not_fill():
    bars = _bars([Decimal("100")] * 5)
    seen: list[int] = []

    class Spy(Scripted):
        def generate(self, known):
            seen.append(len(known))
            return super().generate(known)

    result = run_backtest(
        Spy([Signal(1, "ENTER_LONG", "too early"), Signal(3, "EXIT_LONG", "too early")]),
        bars,
        fixture_schedule(),
        RiskGuardian(),
        seed=FIXTURE_SEED,
    )
    assert result.fills == ()
    assert result.rejected_orders == ()
    assert result.abstained is True
    assert result.regime == "unknown"
    assert result.regime_confidence <= Decimal("0.2")
    assert result.promoted is False
    assert seen
    assert all(length < len(bars) for length in seen)


def test_backtester_only_passes_bars_known_at_t():
    bars = synthetic_research_bars()
    seen: list[int] = []

    class Spy:
        metadata = StrategyMetadata(
            name="spy",
            source="test",
            hypothesis="Record how many bars the engine reveals.",
            rules="Emit nothing.",
            status="specified",
            validation="unvalidated",
            parameters={},
        )

        def generate(self, known):
            seen.append(len(known))
            return []

    run_backtest(Spy(), bars, fixture_schedule(), RiskGuardian(), seed=FIXTURE_SEED)
    assert seen == list(range(1, len(bars)))


def test_synthetic_backtest_endpoint_is_labeled(tmp_path):
    reset_settings_cache()
    app = create_app(Settings(live_trading_enabled=False, mode="paper", database_url=f"sqlite+pysqlite:///{tmp_path}/api.sqlite"))
    client = TestClient(app)
    payload = client.get("/api/backtests/synthetic").json()
    again = client.get("/api/backtests/synthetic?seed=7").json()
    assert payload == again
    assert payload["label"] == "SIMULATION / SYNTHETIC"
    assert payload["synthetic"] is True
    assert payload["seed"] == 7
    assert payload["live_pnl"] is None
    assert payload["index_levels"] is None
    assert payload["profit_claim"] is False
    assert len(payload["runs"]) == 3
    for run in payload["runs"]:
        assert run["label"] == "SIMULATION / SYNTHETIC"
        assert run["profit_claim"] is False
        assert run["promoted"] is False
        assert run["fail_closed"] is False
    regime = client.get("/api/regime").json()
    assert regime["regime"] == "unknown"
    assert regime["indices"] == []
    assert regime["levels"] is None
    with pytest.raises(ValueError):
        synthetic_research_bars(seed=-1)
