"""Labeled synthetic OHLCV. Not a market and not a backtest sample of a listed name."""

from datetime import date, timedelta
from decimal import Decimal

from quantnexus.strategies.base import Bar

SYNTHETIC_DISCLAIMER = (
    "SYNTHETIC FIXTURE — not market data. Not a backtest of a listed instrument. "
    "Not evidence of profitability."
)


def synthetic_research_bars() -> list[Bar]:
    """A deterministic path with a flat stretch, a decline, a rise, and another decline.

    The path exists so the included rules can emit signals in tests. It is not a
    sample of NSE or BSE prices.
    """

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
