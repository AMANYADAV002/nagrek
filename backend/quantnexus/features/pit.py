"""Point-in-time slices.

values_known_at(series, t) is series[: t + 1]. A feature built from that slice
cannot see observation t+1.
"""

from decimal import Decimal

from quantnexus.mathlib.money import D


def values_known_at(series: list, index: int) -> list:
    if index < 0 or index >= len(series):
        raise IndexError("feature index is outside the series")
    return list(series[: index + 1])


def rolling_mean_at(series: list, index: int, window: int) -> Decimal:
    """Simple mean of the window ending at index, inclusive. Does not read index+1."""

    if window < 1:
        raise ValueError("window must be positive")
    known = values_known_at(series, index)
    if len(known) < window:
        raise ValueError("insufficient history")
    chunk = [D(item) for item in known[-window:]]
    return sum(chunk, Decimal(0)) / Decimal(window)
