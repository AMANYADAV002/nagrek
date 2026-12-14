"""Point-in-time indicators for cash equities.

Each function at index t uses observations at indexes <= t only.
"""

from dataclasses import dataclass
from decimal import Decimal
from typing import Sequence

from quantnexus.mathlib.metrics import sample_stdev
from quantnexus.mathlib.money import D


def roc(closes: Sequence[Decimal | str | int], index: int, lookback: int) -> Decimal:
    """Rate of change (close[index] - close[index-lookback]) / close[index-lookback]."""

    if lookback <= 0:
        raise ValueError("lookback must be positive")
    if index - lookback < 0 or index >= len(closes):
        raise IndexError("rate of change window is outside the series")
    start = _positive(closes[index - lookback], "close")
    end = _positive(closes[index], "close")
    return (end - start) / start


def relative_strength(
    asset: Sequence[Decimal | str | int],
    benchmark: Sequence[Decimal | str | int],
) -> list[Decimal]:
    """Price relative asset/benchmark at each shared index. Lengths must match."""

    if len(asset) != len(benchmark):
        raise ValueError("asset and benchmark series must have the same length")
    return [relative_strength_at(asset, benchmark, index) for index in range(len(asset))]


def relative_strength_at(
    asset: Sequence[Decimal | str | int],
    benchmark: Sequence[Decimal | str | int],
    index: int,
) -> Decimal:
    """Price relative at one index. Does not read index+1."""

    if index < 0 or index >= len(asset) or index >= len(benchmark):
        raise IndexError("relative strength index is outside the series")
    denominator = _positive(benchmark[index], "benchmark")
    return _positive(asset[index], "asset") / denominator


def rsi(closes: Sequence[Decimal | str | int], period: int = 14) -> list[Decimal | None]:
    """Wilder RSI.

    The first value is at index `period`, seeded with the simple average of the
    first `period` gains and losses. Later values use Wilder smoothing.

    Zero-loss edge: if average loss is 0 and average gain is positive, RSI is 100.
    If average gain is 0 and average loss is positive, RSI is 0.
    If both averages are 0, RSI is 50. None of these branches divide by zero.
    """

    if period < 1:
        raise ValueError("RSI period must be positive")
    prices = [_positive(item, "close") for item in closes]
    output: list[Decimal | None] = [None] * len(prices)
    if len(prices) <= period:
        return output
    gains: list[Decimal] = []
    losses: list[Decimal] = []
    for index in range(1, period + 1):
        delta = prices[index] - prices[index - 1]
        gains.append(delta if delta > 0 else Decimal(0))
        losses.append(-delta if delta < 0 else Decimal(0))
    avg_gain = sum(gains, Decimal(0)) / Decimal(period)
    avg_loss = sum(losses, Decimal(0)) / Decimal(period)
    output[period] = _rsi_from_averages(avg_gain, avg_loss)
    for index in range(period + 1, len(prices)):
        delta = prices[index] - prices[index - 1]
        gain = delta if delta > 0 else Decimal(0)
        loss = -delta if delta < 0 else Decimal(0)
        avg_gain = (avg_gain * Decimal(period - 1) + gain) / Decimal(period)
        avg_loss = (avg_loss * Decimal(period - 1) + loss) / Decimal(period)
        output[index] = _rsi_from_averages(avg_gain, avg_loss)
    return output


def _rsi_from_averages(avg_gain: Decimal, avg_loss: Decimal) -> Decimal:
    if avg_loss == 0 and avg_gain == 0:
        return Decimal(50)
    if avg_loss == 0:
        return Decimal(100)
    if avg_gain == 0:
        return Decimal(0)
    ratio = avg_gain / avg_loss
    return Decimal(100) - (Decimal(100) / (Decimal(1) + ratio))


@dataclass(frozen=True)
class BollingerPoint:
    middle: Decimal
    upper: Decimal
    lower: Decimal
    stdev: Decimal


def bollinger(
    closes: Sequence[Decimal | str | int],
    period: int = 20,
    width: Decimal | str | int = 2,
) -> list[BollingerPoint | None]:
    """Bollinger bands. Middle is the simple average. Deviation is the sample stdev.

    Undefined until `period` closes exist, and undefined for period < 2 because
    the sample deviation would be undefined. A constant window has width 0.
    """

    if period < 2:
        raise ValueError("Bollinger period must be at least 2")
    multiplier = D(width)
    if multiplier < 0:
        raise ValueError("Bollinger width must be non-negative")
    prices = [D(item) for item in closes]
    output: list[BollingerPoint | None] = [None] * len(prices)
    for index in range(period - 1, len(prices)):
        window = prices[index - period + 1 : index + 1]
        middle = sum(window, Decimal(0)) / Decimal(period)
        deviation = sample_stdev(window)
        if deviation is None:
            continue
        output[index] = BollingerPoint(
            middle=middle,
            upper=middle + multiplier * deviation,
            lower=middle - multiplier * deviation,
            stdev=deviation,
        )
    return output


def vwap(
    highs: Sequence[Decimal | str | int],
    lows: Sequence[Decimal | str | int],
    closes: Sequence[Decimal | str | int],
    volumes: Sequence[int],
) -> list[Decimal | None]:
    """Cumulative VWAP of typical price (high+low+close)/3.

    The caller supplies one session. Index t uses bars 0..t only.
    None while cumulative volume is 0.
    """

    if not (len(highs) == len(lows) == len(closes) == len(volumes)):
        raise ValueError("VWAP inputs must have the same length")
    output: list[Decimal | None] = []
    traded_value = Decimal(0)
    traded_volume = Decimal(0)
    for index, volume in enumerate(volumes):
        if isinstance(volume, bool) or not isinstance(volume, int) or volume < 0:
            raise ValueError("volume must be a non-negative integer")
        typical = (
            _positive(highs[index], "high")
            + _positive(lows[index], "low")
            + _positive(closes[index], "close")
        ) / Decimal(3)
        traded_value += typical * Decimal(volume)
        traded_volume += Decimal(volume)
        if traded_volume == 0:
            output.append(None)
        else:
            output.append(traded_value / traded_volume)
    return output


def atr(
    highs: Sequence[Decimal | str | int],
    lows: Sequence[Decimal | str | int],
    closes: Sequence[Decimal | str | int],
    period: int = 14,
) -> list[Decimal | None]:
    """Wilder average true range.

    True range starts at the second bar. The seed ATR is the simple average of
    the first `period` true ranges and is placed at index `period`. Later bars
    use Wilder smoothing: (prior * (period-1) + true range) / period.
    """

    if period < 1:
        raise ValueError("ATR period must be positive")
    if not (len(highs) == len(lows) == len(closes)):
        raise ValueError("ATR inputs must have the same length")
    high = [_positive(item, "high") for item in highs]
    low = [_positive(item, "low") for item in lows]
    close = [_positive(item, "close") for item in closes]
    ranges: list[Decimal | None] = [None]
    for index in range(1, len(close)):
        span = high[index] - low[index]
        if span < 0:
            raise ValueError("high must be greater than or equal to low")
        ranges.append(
            max(span, abs(high[index] - close[index - 1]), abs(low[index] - close[index - 1]))
        )
    output: list[Decimal | None] = [None] * len(close)
    if len(close) <= period:
        return output
    seed = ranges[1 : period + 1]
    current = sum(seed, Decimal(0)) / Decimal(period)  # type: ignore[arg-type]
    output[period] = current
    for index in range(period + 1, len(close)):
        current = (current * Decimal(period - 1) + ranges[index]) / Decimal(period)  # type: ignore[operator]
        output[index] = current
    return output


def zscore_at(
    values: Sequence[Decimal | str | int],
    index: int,
    window: int,
) -> Decimal | None:
    """Sample z-score of values[index] inside the window ending at index.

    The window is values[index-window+1 : index+1]. It does not read index+1.
    None when the window is incomplete or the sample deviation is 0.
    """

    if window < 2:
        raise ValueError("z-score window must be at least 2")
    if index < window - 1 or index >= len(values):
        return None
    window_values = [D(item) for item in values[index - window + 1 : index + 1]]
    deviation = sample_stdev(window_values)
    if deviation is None or deviation == 0:
        return None
    mean = sum(window_values, Decimal(0)) / Decimal(window)
    return (window_values[-1] - mean) / deviation


def _positive(value: Decimal | str | int, name: str) -> Decimal:
    number = D(value)
    if number <= 0:
        raise ValueError(f"{name} must be positive")
    return number
