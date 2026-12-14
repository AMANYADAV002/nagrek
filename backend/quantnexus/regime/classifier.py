"""Deterministic regime labels from price rules.

This is not a trained model. Trend uses the slope of the last window, realized
volatility is the sample standard deviation of simple returns in that window,
and breadth is used only when the caller supplies it. Empty or short input is
`unknown` with low confidence, and the strategy engine abstains.
"""

from dataclasses import dataclass
from decimal import Decimal
from typing import Sequence

from quantnexus.mathlib.metrics import sample_stdev, simple_return
from quantnexus.mathlib.money import D, MoneyTypeError
from quantnexus.strategies.base import Signal

MIN_BARS = 20
SLOPE_UP = Decimal("0.05")
SLOPE_DOWN = Decimal("-0.05")
HIGH_VOL = Decimal("0.03")
LOW_CONFIDENCE = Decimal("0.2")


@dataclass(frozen=True)
class RegimeAssessment:
    regime: str
    confidence: Decimal
    abstain: bool
    reason: str


def classify_regime(
    closes: Sequence[Decimal | str | int],
    breadth: Decimal | str | int | Sequence[bool] | None = None,
    min_bars: int = MIN_BARS,
) -> RegimeAssessment:
    """Label the closes that are already known. Does not read past the sequence."""

    if isinstance(min_bars, bool) or not isinstance(min_bars, int) or min_bars < 2:
        raise ValueError("min_bars must be an integer of at least 2")
    try:
        series = [D(price) for price in closes]
    except MoneyTypeError as exc:
        raise ValueError("closes must be exact decimals") from exc

    if len(series) == 0:
        return _unknown(Decimal("0"), "empty sample")
    if len(series) < min_bars:
        return _unknown(Decimal("0.1"), "insufficient sample")
    if any(price <= 0 for price in series):
        return _unknown(Decimal("0"), "non-positive price")

    fraction = _breadth_fraction(breadth)
    if fraction == "invalid":
        return _unknown(Decimal("0.1"), "breadth is missing or outside 0 to 1")

    window = series[-min_bars:]
    slope = (window[-1] - window[0]) / window[0]
    returns = [simple_return(window[index], window[index + 1]) for index in range(len(window) - 1)]
    vol = sample_stdev(returns)
    if vol is None:
        return _unknown(Decimal("0.1"), "realized volatility is undefined")

    if vol >= HIGH_VOL:
        regime = "high_volatility"
        confidence = Decimal("0.6")
    elif slope >= SLOPE_UP:
        regime = "uptrend"
        confidence = Decimal("0.7")
    elif slope <= SLOPE_DOWN:
        regime = "downtrend"
        confidence = Decimal("0.7")
    else:
        regime = "range"
        confidence = Decimal("0.55")

    if isinstance(fraction, Decimal):
        disagrees = (regime == "uptrend" and fraction < Decimal("0.4")) or (
            regime == "downtrend" and fraction > Decimal("0.6")
        )
        if disagrees:
            confidence = Decimal("0.5")

    return RegimeAssessment(
        regime=regime,
        confidence=confidence,
        abstain=False,
        reason="rules on trend slope, realized volatility, and breadth when supplied",
    )


def orders_for_regime(signals: Sequence[Signal], assessment: RegimeAssessment) -> list[Signal]:
    """Drop every signal when the assessment says to abstain."""

    if assessment.abstain or assessment.regime == "unknown":
        return []
    return list(signals)


def _unknown(confidence: Decimal, reason: str) -> RegimeAssessment:
    if confidence > LOW_CONFIDENCE:
        raise ValueError("unknown confidence must stay low")
    return RegimeAssessment("unknown", confidence, True, reason)


def _breadth_fraction(breadth) -> Decimal | str | None:
    if breadth is None:
        return None
    if isinstance(breadth, (list, tuple)):
        if len(breadth) == 0 or not all(isinstance(item, bool) for item in breadth):
            return "invalid"
        advancing = sum(1 for item in breadth if item)
        return Decimal(advancing) / Decimal(len(breadth))
    try:
        value = D(breadth)
    except MoneyTypeError:
        return "invalid"
    if value < 0 or value > 1:
        return "invalid"
    return value
