from decimal import Decimal

import pytest

from quantnexus.mathlib import (
    D,
    MoneyTypeError,
    atr,
    bollinger,
    cagr,
    cumulative_return,
    expectancy_net,
    fractional_kelly,
    historical_volatility,
    log_return,
    max_drawdown,
    position_size,
    profit_factor,
    relative_strength_at,
    roc,
    rsi,
    sharpe,
    simple_return,
    sortino,
    vwap,
    zscore_at,
)


def test_decimal_rejects_float_bool_and_non_finite():
    with pytest.raises(MoneyTypeError):
        D(1.25)
    with pytest.raises(MoneyTypeError):
        D(True)
    with pytest.raises(MoneyTypeError):
        D(Decimal("NaN"))
    assert D("10.50") == Decimal("10.50")
    assert D(10) == Decimal(10)


def test_simple_log_and_cumulative_returns():
    assert simple_return(100, 110) == Decimal("0.1")
    assert abs(log_return(1, Decimal(1).exp()) - Decimal(1)) < Decimal("1e-12")
    assert cumulative_return([Decimal("0.1"), Decimal("-0.1")]) == Decimal("-0.01")
    assert cumulative_return([]) is None
    with pytest.raises(ValueError):
        simple_return(0, 10)
    with pytest.raises(ValueError):
        simple_return(-1, 10)


def test_cagr_and_volatility():
    growth = cagr(100, 121, 2)
    assert abs(growth - Decimal("0.1")) < Decimal("1e-9")
    assert historical_volatility([Decimal("0.01")], 252) is None
    assert historical_volatility([Decimal("0.01"), Decimal("0.01")], 252) == Decimal(0)
    deviation = (Decimal("0.0002")).sqrt()
    expected = Decimal("0.02") / deviation * Decimal(252).sqrt()
    assert sharpe([Decimal("0.01"), Decimal("0.03")], periods_per_year=252) == expected
    assert sharpe([Decimal("0.01"), Decimal("0.01")], periods_per_year=252) is None
    assert sortino([Decimal("0.02"), Decimal("0.01")], periods_per_year=252) is None
    assert sortino([Decimal("0.02"), Decimal("-0.02")], periods_per_year=252) == Decimal(0)


def test_max_drawdown_and_trade_stats():
    drawdown = max_drawdown([100, 120, 90, 110])
    assert drawdown is not None
    assert drawdown.magnitude == Decimal("0.25")
    assert drawdown.peak_index == 1
    assert drawdown.trough_index == 2
    assert max_drawdown([]) is None
    winners_only = profit_factor([Decimal("10"), Decimal("5")])
    assert winners_only.defined is False
    assert winners_only.value is None
    mixed = profit_factor([Decimal("10"), Decimal("-5"), Decimal("5")])
    assert mixed.defined is True
    assert mixed.value == Decimal(3)
    assert profit_factor([Decimal("-5")]).value == Decimal(0)
    assert expectancy_net([Decimal("10"), Decimal("-4")], [Decimal("1"), Decimal("1")]) == Decimal(2)
    assert expectancy_net([], []) is None


def test_rsi_zero_loss_edge_and_ordinary_value():
    assert rsi([10, 11, 12, 13], period=3)[3] == Decimal(100)
    assert rsi([13, 12, 11, 10], period=3)[3] == Decimal(0)
    assert rsi([5, 5, 5, 5], period=3)[3] == Decimal(50)
    assert rsi([10, 11, 10, 12], period=3)[3] == Decimal(75)


def test_atr_bollinger_vwap_roc_and_point_in_time_zscore():
    ranges = atr([10, 11, 12, 14], [8, 9, 10, 10], [9, 10, 11, 13], period=3)
    assert ranges[2] is None
    assert ranges[3] == Decimal(8) / Decimal(3)
    bands = bollinger([10, 12], period=2, width=2)
    assert bands[1] is not None
    assert bands[1].middle == Decimal(11)
    assert bands[1].upper == bands[1].middle + Decimal(2) * bands[1].stdev
    assert bands[1].lower == bands[1].middle - Decimal(2) * bands[1].stdev
    assert bands[1].stdev == Decimal(2).sqrt()
    assert vwap([10, 12], [8, 10], [9, 11], [10, 30])[1] == Decimal("10.5")
    assert vwap([10], [8], [9], [0])[0] is None
    assert roc([10, 11, 13], 2, 2) == Decimal("0.3")
    assert zscore_at([1, 2, 3], 2, 3) == Decimal(1)
    assert zscore_at([1, 2, 3], 1, 3) is None
    assert zscore_at([5, 5, 5], 2, 3) is None
    series = [Decimal(i) for i in range(6)]
    tampered = series.copy()
    tampered.append(Decimal("1000"))
    assert zscore_at(series, 5, 3) == zscore_at(tampered, 5, 3)
    assert relative_strength_at([20, 30], [10, 10], 0) == Decimal(2)


def test_fractional_kelly_is_research_only_and_capped():
    suggestion = fractional_kelly(Decimal("0.6"), Decimal(1), Decimal("0.25"))
    assert suggestion.orders_authorized is False
    assert suggestion.research_only is True
    assert suggestion.suggested_fraction == Decimal("0.0025")
    assert suggestion.capped is True
    flat = fractional_kelly(Decimal("0.4"), Decimal(1))
    assert flat.suggested_fraction == Decimal(0)
    with pytest.raises(ValueError):
        fractional_kelly(Decimal("0.6"), Decimal(1), Decimal(1))
    with pytest.raises(ValueError):
        fractional_kelly(Decimal("0.6"), Decimal(1), Decimal("0.25"), Decimal("0.5"))


def test_position_size_floors_and_applies_caps():
    sized = position_size(
        Decimal("100000"),
        Decimal("0.0025"),
        Decimal("2.5"),
        price=Decimal("100"),
        cash=Decimal("100000"),
        bar_volume=100000,
    )
    assert sized.shares == 100
    assert sized.accepted is True
    floored = position_size(
        Decimal("1000"),
        Decimal("0.0025"),
        Decimal(1),
        price=Decimal(10),
        cash=Decimal(1000),
        bar_volume=10000,
        max_participation=Decimal("0.5"),
    )
    assert floored.shares == 2
    liquid = position_size(
        Decimal("1000"),
        Decimal("0.0025"),
        Decimal(1),
        price=Decimal(10),
        cash=Decimal(1000),
        bar_volume=10,
        max_participation=Decimal("0.1"),
    )
    assert liquid.shares == 1
    assert "liquidity" in liquid.binding_caps
    concentrated = position_size(
        Decimal("1000"),
        Decimal("0.0025"),
        Decimal(1),
        price=Decimal(10),
        cash=Decimal(1000),
        bar_volume=10000,
        max_notional_fraction=Decimal("0.01"),
    )
    assert concentrated.shares == 1
    cash_capped = position_size(
        Decimal("1000"),
        Decimal("0.0025"),
        Decimal(1),
        price=Decimal(10),
        cash=Decimal(15),
        bar_volume=10000,
    )
    assert cash_capped.shares == 1
    blocked = position_size(
        Decimal("1000"),
        Decimal("0.01"),
        Decimal(1),
        price=Decimal(10),
        cash=Decimal(1000),
        bar_volume=10000,
    )
    assert blocked.shares == 0
    assert blocked.accepted is False
    with pytest.raises(ValueError):
        position_size(
            Decimal("1000"),
            Decimal("0.0025"),
            Decimal(0),
            price=Decimal(10),
            cash=Decimal(1000),
            bar_volume=1000,
        )
