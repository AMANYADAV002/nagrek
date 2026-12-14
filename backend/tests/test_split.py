from decimal import Decimal

from quantnexus.features.pit import rolling_mean_at
from quantnexus.research.split import chronological_split, walk_forward
from quantnexus.strategies.base import Bar
from quantnexus.strategies.fixtures import synthetic_research_bars
from quantnexus.strategies.sma_trend import SmaTrendStrategy


def test_split_is_chronological_and_does_not_shuffle():
    items = [3, 1, 2, 9, 8, 7, 4, 5, 6]
    split = chronological_split(items, 3, 3)
    assert split.status == "complete"
    assert list(split.train) == [3, 1, 2]
    assert list(split.validation) == [9, 8, 7]
    assert list(split.test) == [4, 5, 6]
    assert list(split.train + split.validation + split.test) == items
    small = chronological_split(list(range(5)), 3, 3)
    assert small.status == "INCONCLUSIVE"
    assert small.train == () and small.validation == () and small.test == ()


def test_signal_and_feature_at_t_ignore_later_bars():
    bars = synthetic_research_bars()
    closes = [bar.close for bar in bars]
    t = 50
    strategy = SmaTrendStrategy()
    known = [signal for signal in strategy.generate(bars[: t + 1]) if signal.bar_index <= t]
    full = [signal for signal in strategy.generate(bars) if signal.bar_index <= t]
    assert known == full
    future = bars[t + 1]
    tampered_future = Bar(
        trade_date=future.trade_date,
        open=future.open,
        high=future.close + Decimal("80"),
        low=future.low,
        close=future.close + Decimal("50"),
        volume=future.volume,
        synthetic=True,
        symbol=future.symbol,
    )
    tampered = bars[: t + 1] + [tampered_future] + bars[t + 2 :]
    assert [signal for signal in strategy.generate(tampered[: t + 1]) if signal.bar_index <= t] == known
    tampered_closes = closes.copy()
    tampered_closes[t + 1] = closes[t + 1] + Decimal("50")
    assert rolling_mean_at(closes, t, 10) == rolling_mean_at(tampered_closes, t, 10)

    def leaky(series, index):
        return series[index + 1]

    assert leaky(closes, t) != leaky(tampered_closes, t)


def test_walk_forward_does_not_use_the_test_window_to_choose():
    scored: list[tuple] = []

    def score(train, candidate):
        scored.append(tuple(train))
        return Decimal(1) if candidate == (train[-1] % 3) else Decimal(0)

    base = list(range(20))
    tail = list(range(10)) + [99, 98, 97, 96, 95]
    first = walk_forward(base, 10, 5, 20, (0, 1, 2), score)
    scored.clear()
    second = walk_forward(tail, 10, 5, 20, (0, 1, 2), score)
    assert first.status == "complete"
    assert second.status == "complete"
    assert first.profit_claim is False
    assert second.profit_claim is False
    assert first.folds[0].chosen == second.folds[0].chosen == 0
    assert first.folds[0].test != second.folds[0].test
    assert set(first.folds[0].train).isdisjoint(first.folds[0].test)
    assert first.folds[0].test not in scored
    for fold in second.folds:
        assert fold.train in scored
        assert fold.test not in scored

    called = False

    def unused(train, candidate):
        nonlocal called
        called = True
        return Decimal(1)

    small = walk_forward(list(range(8)), 10, 5, 5, (1,), unused)
    assert small.status == "INCONCLUSIVE"
    assert small.folds == ()
    assert called is False
