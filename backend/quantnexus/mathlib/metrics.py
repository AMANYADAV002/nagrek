"""Return, risk, and trade-sample statistics.

Definitions use sample statistics (divisor n-1) where a deviation is required.
A zero divisor never becomes infinity. The result is None when the statistic
is undefined, including when the sample is too small.
"""

from dataclasses import dataclass
from decimal import Decimal
from typing import Sequence

from quantnexus.mathlib.money import D


def simple_return(start_price: Decimal | str | int, end_price: Decimal | str | int) -> Decimal:
    """Simple return (end - start) / start. Prices must be positive."""

    start = _positive(start_price, "start price")
    end = _positive(end_price, "end price")
    return (end - start) / start


def log_return(start_price: Decimal | str | int, end_price: Decimal | str | int) -> Decimal:
    """Natural log of end/start. Prices must be positive."""

    start = _positive(start_price, "start price")
    end = _positive(end_price, "end price")
    return (end / start).ln()


def cumulative_return(returns: Sequence[Decimal | str | int]) -> Decimal | None:
    """Compound simple returns: product(1 + r) - 1. Empty input is undefined."""

    if len(returns) == 0:
        return None
    wealth = Decimal(1)
    for item in returns:
        wealth *= Decimal(1) + D(item)
    return wealth - Decimal(1)


def cagr(
    start_value: Decimal | str | int,
    end_value: Decimal | str | int,
    years: Decimal | str | int,
) -> Decimal:
    """(end / start) ** (1 / years) - 1. Start, end, and years must be positive."""

    start = _positive(start_value, "start value")
    end = _positive(end_value, "end value")
    span = _positive(years, "years")
    return (end / start) ** (Decimal(1) / span) - Decimal(1)


def sample_stdev(values: Sequence[Decimal]) -> Decimal | None:
    """Sample standard deviation. None when fewer than two observations."""

    count = len(values)
    if count < 2:
        return None
    mean = sum(values, Decimal(0)) / Decimal(count)
    variance = sum((item - mean) ** 2 for item in values) / Decimal(count - 1)
    return variance.sqrt()


def historical_volatility(
    returns: Sequence[Decimal | str | int],
    periods_per_year: int,
) -> Decimal | None:
    """Annualized sample volatility of simple returns.

    None when fewer than two returns. A constant series has volatility 0,
    which is defined. periods_per_year must be positive.
    """

    if periods_per_year <= 0:
        raise ValueError("periods_per_year must be positive")
    series = [D(item) for item in returns]
    deviation = sample_stdev(series)
    if deviation is None:
        return None
    return deviation * Decimal(periods_per_year).sqrt()


def sharpe(
    returns: Sequence[Decimal | str | int],
    *,
    risk_free_per_period: Decimal | str | int = 0,
    periods_per_year: int,
) -> Decimal | None:
    """Annualized Sharpe ratio of excess simple returns.

    None when the sample has fewer than two points or the excess deviation is 0.
    A zero deviation is not reported as an infinite ratio.
    """

    if periods_per_year <= 0:
        raise ValueError("periods_per_year must be positive")
    risk_free = D(risk_free_per_period)
    excess = [D(item) - risk_free for item in returns]
    deviation = sample_stdev(excess)
    if deviation is None or deviation == 0:
        return None
    mean = sum(excess, Decimal(0)) / Decimal(len(excess))
    return mean / deviation * Decimal(periods_per_year).sqrt()


def sortino(
    returns: Sequence[Decimal | str | int],
    *,
    risk_free_per_period: Decimal | str | int = 0,
    periods_per_year: int,
) -> Decimal | None:
    """Annualized Sortino ratio.

    Downside deviation uses the full sample (n-1). Non-negative excess returns
    contribute 0 to the squared sum. None when n < 2 or the downside deviation
    is 0. A zero downside deviation is not reported as an infinite ratio.
    """

    if periods_per_year <= 0:
        raise ValueError("periods_per_year must be positive")
    risk_free = D(risk_free_per_period)
    excess = [D(item) - risk_free for item in returns]
    count = len(excess)
    if count < 2:
        return None
    downside = sum(min(item, Decimal(0)) ** 2 for item in excess) / Decimal(count - 1)
    deviation = downside.sqrt()
    if deviation == 0:
        return None
    mean = sum(excess, Decimal(0)) / Decimal(count)
    return mean / deviation * Decimal(periods_per_year).sqrt()


@dataclass(frozen=True)
class Drawdown:
    """Peak-to-trough decline as a non-negative fraction of the peak."""

    magnitude: Decimal
    peak_index: int
    trough_index: int


def max_drawdown(equity: Sequence[Decimal | str | int]) -> Drawdown | None:
    """Largest peak-to-trough decline. Empty input is undefined.

    Magnitude is >= 0. A series that only rises has magnitude 0.
    Equity observations must be positive.
    """

    if len(equity) == 0:
        return None
    peak = _positive(equity[0], "equity")
    peak_index = 0
    worst = Decimal(0)
    worst_peak = 0
    worst_trough = 0
    for index, raw in enumerate(equity):
        level = _positive(raw, "equity")
        if level > peak:
            peak = level
            peak_index = index
        decline = (peak - level) / peak
        if decline > worst:
            worst = decline
            worst_peak = peak_index
            worst_trough = index
    return Drawdown(magnitude=worst, peak_index=worst_peak, trough_index=worst_trough)


@dataclass(frozen=True)
class ProfitFactor:
    """Gross profits divided by absolute gross losses.

    Undefined when there are no losing trades, including a sample of only
    winners. The undefined case is not represented as infinity.
    """

    value: Decimal | None
    defined: bool
    reason: str | None


def profit_factor(trade_pnls: Sequence[Decimal | str | int]) -> ProfitFactor:
    if len(trade_pnls) == 0:
        return ProfitFactor(None, False, "no trades")
    profits = Decimal(0)
    losses = Decimal(0)
    for raw in trade_pnls:
        pnl = D(raw)
        if pnl > 0:
            profits += pnl
        elif pnl < 0:
            losses += -pnl
    if losses == 0:
        return ProfitFactor(
            None,
            False,
            "zero losses; profit factor is undefined and is not infinite",
        )
    return ProfitFactor(profits / losses, True, None)


def expectancy_net(
    trade_pnls: Sequence[Decimal | str | int],
    trade_costs: Sequence[Decimal | str | int],
) -> Decimal | None:
    """Mean of per-trade pnl minus that trade's costs. None when there are no trades."""

    if len(trade_pnls) != len(trade_costs):
        raise ValueError("trade pnls and costs must have the same length")
    if len(trade_pnls) == 0:
        return None
    nets = [D(pnl) - D(cost) for pnl, cost in zip(trade_pnls, trade_costs)]
    return sum(nets, Decimal(0)) / Decimal(len(nets))


def _positive(value: Decimal | str | int, name: str) -> Decimal:
    number = D(value)
    if number <= 0:
        raise ValueError(f"{name} must be positive")
    return number
