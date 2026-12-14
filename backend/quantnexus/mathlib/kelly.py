"""Fractional Kelly as a research note.

This function cannot authorize an order. The suggested fraction is capped at
half-Kelly and at the hard risk-per-trade cap. Risk Guardian does not read it.
"""

from dataclasses import dataclass
from decimal import Decimal

from quantnexus.mathlib.money import D

MAX_KELLY_FRACTION = Decimal("0.5")
KELLY_HARD_CAP = Decimal("0.0025")


@dataclass(frozen=True)
class KellySuggestion:
    unconstrained: Decimal
    suggested_fraction: Decimal
    research_only: bool
    orders_authorized: bool
    capped: bool


def fractional_kelly(
    win_probability: Decimal | str | int,
    payoff_ratio: Decimal | str | int,
    fraction: Decimal | str | int = Decimal("0.25"),
    hard_cap: Decimal | str | int = KELLY_HARD_CAP,
) -> KellySuggestion:
    """f* = p - (1-p)/b, then min(max(f*, 0) * fraction, hard_cap).

    fraction must be in (0, 0.5]. hard_cap must be in (0, 0.0025].
    orders_authorized is always False.
    """

    probability = D(win_probability)
    payoff = D(payoff_ratio)
    scaled = D(fraction)
    cap = D(hard_cap)
    if probability < 0 or probability > 1:
        raise ValueError("win probability must be between 0 and 1")
    if payoff <= 0:
        raise ValueError("payoff ratio must be positive")
    if scaled <= 0 or scaled > MAX_KELLY_FRACTION:
        raise ValueError("Kelly fraction cannot exceed one half")
    if cap <= 0 or cap > KELLY_HARD_CAP:
        raise ValueError("Kelly hard cap cannot exceed the risk-per-trade cap")
    unconstrained = probability - (Decimal(1) - probability) / payoff
    raw = unconstrained if unconstrained > 0 else Decimal(0)
    sized = raw * scaled
    return KellySuggestion(
        unconstrained=unconstrained,
        suggested_fraction=min(sized, cap),
        research_only=True,
        orders_authorized=False,
        capped=sized > cap,
    )
