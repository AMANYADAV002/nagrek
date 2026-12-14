from decimal import Decimal

from quantnexus.regime.classifier import classify_regime, orders_for_regime
from quantnexus.strategies.base import Signal


def test_empty_or_short_samples_are_unknown_and_the_engine_abstains():
    empty = classify_regime([])
    short = classify_regime([Decimal("100")] * 5)
    assert empty.regime == "unknown"
    assert short.regime == "unknown"
    assert empty.confidence == Decimal("0")
    assert short.confidence <= Decimal("0.2")
    assert empty.abstain is True
    assert short.abstain is True
    signal = Signal(0, "ENTER_LONG", "would trade if a regime were known")
    assert orders_for_regime([signal], empty) == []
    assert orders_for_regime([signal], short) == []
    assert classify_regime([Decimal("100")] * 20, breadth=[]) .regime == "unknown"
    assert classify_regime([Decimal("100")] * 20, breadth=Decimal("-0.1")).abstain is True


def test_rules_use_slope_volatility_and_breadth_without_training():
    up = classify_regime([Decimal(100) + Decimal(index) for index in range(20)])
    down = classify_regime([Decimal(200) - Decimal(index) for index in range(20)])
    flat = classify_regime([Decimal("100")] * 20)
    jumpy = classify_regime([Decimal("100") if index % 2 == 0 else Decimal("130") for index in range(20)])
    assert up.regime == "uptrend"
    assert up.abstain is False
    assert up.confidence == Decimal("0.7")
    assert down.regime == "downtrend"
    assert flat.regime == "range"
    assert jumpy.regime == "high_volatility"
    narrow = classify_regime([Decimal(100) + Decimal(index) for index in range(20)], breadth=Decimal("0.2"))
    broad = classify_regime([Decimal(100) + Decimal(index) for index in range(20)], breadth=(True, True, True, False))
    assert narrow.regime == "uptrend"
    assert narrow.confidence == Decimal("0.5")
    assert broad.regime == "uptrend"
    assert broad.confidence == Decimal("0.7")
    assert classify_regime([Decimal(100) + Decimal(index) for index in range(20)]) == up
    later = [Decimal(100) + Decimal(index) for index in range(20)] + [Decimal("1000")]
    assert classify_regime(later[:20]) == up
