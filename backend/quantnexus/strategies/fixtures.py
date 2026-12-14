"""Labeled synthetic OHLCV. Not a market and not a backtest sample of a listed name."""

import random
from datetime import date, timedelta
from decimal import Decimal

from quantnexus.strategies.base import Bar

SYNTHETIC_DISCLAIMER = (
    "SYNTHETIC FIXTURE — not market data. Not a backtest of a listed instrument. "
    "Not evidence of profitability."
)
SIMULATION_LABEL = "SIMULATION / SYNTHETIC"
FIXTURE_SEED = 7


def synthetic_research_bars(seed: int = FIXTURE_SEED) -> list[Bar]:
    """A deterministic path. The same seed returns the same bars.

    Seed 7 is the crafted path the included rules can emit signals on. Any other
    non-negative seed is a separate labeled walk. Neither path is NSE or BSE prices.
    """

    if isinstance(seed, bool) or not isinstance(seed, int) or seed < 0:
        raise ValueError("seed must be a non-negative int")
    if seed != FIXTURE_SEED:
        return _seeded_bars(seed)
    closes: list[Decimal] = [Decimal("100")] * 40
    price = Decimal("100")
    for _ in range(12):
        price -= Decimal("3")
        closes.append(price)
    for _ in range(20):
        price += Decimal("4")
        closes.append(price)
    for _ in range(24):
        price -= Decimal("4")
        closes.append(price)
    start = date(2024, 1, 2)
    bars: list[Bar] = []
    previous = closes[0]
    for index, close in enumerate(closes):
        open_ = previous if index else close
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


def _seeded_bars(seed: int) -> list[Bar]:
    rng = random.Random(seed)
    cents = 10000
    closes: list[Decimal] = []
    for _ in range(80):
        cents = max(5000, min(20000, cents + rng.randint(-40, 45)))
        closes.append(Decimal(cents) / Decimal("100"))
    start = date(2024, 1, 2)
    bars: list[Bar] = []
    previous = closes[0]
    for index, close in enumerate(closes):
        open_ = previous if index else close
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
