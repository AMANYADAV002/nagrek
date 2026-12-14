"""Whole-share position size for a long cash equity.

shares = floor(equity * risk_fraction / risk_per_share)

The result is then limited by cash (no leverage), a participation cap on the
observed bar volume, and a concentration cap on position notional. A requested
risk fraction above the hard cap yields no shares.
"""

from dataclasses import dataclass
from decimal import ROUND_FLOOR, Decimal

from quantnexus.mathlib.money import D

HARD_RISK_FRACTION = Decimal("0.0025")


@dataclass(frozen=True)
class PositionSizeResult:
    shares: int
    accepted: bool
    binding_caps: tuple[str, ...]
    formula_shares: int


def position_size(
    equity: Decimal | str | int,
    risk_fraction: Decimal | str | int,
    risk_per_share: Decimal | str | int,
    *,
    price: Decimal | str | int,
    cash: Decimal | str | int,
    bar_volume: int,
    max_participation: Decimal | str | int = Decimal("0.05"),
    max_notional_fraction: Decimal | str | int = Decimal("0.10"),
    hard_risk_cap: Decimal | str | int = HARD_RISK_FRACTION,
) -> PositionSizeResult:
    account_equity = _non_negative(equity, "equity")
    requested = D(risk_fraction)
    per_share = D(risk_per_share)
    trade_price = D(price)
    account_cash = _non_negative(cash, "cash")
    participation = D(max_participation)
    concentration = D(max_notional_fraction)
    risk_cap = D(hard_risk_cap)
    if per_share <= 0:
        raise ValueError("risk per share must be positive")
    if trade_price <= 0:
        raise ValueError("price must be positive")
    if isinstance(bar_volume, bool) or not isinstance(bar_volume, int) or bar_volume < 0:
        raise ValueError("bar volume must be a non-negative integer")
    if participation < 0 or participation > 1:
        raise ValueError("participation cap must be between 0 and 1")
    if concentration <= 0 or concentration > 1:
        raise ValueError("concentration cap must be in (0, 1]")
    if risk_cap <= 0 or risk_cap > HARD_RISK_FRACTION:
        raise ValueError("hard risk cap cannot exceed 0.25 percent")
    if requested <= 0:
        raise ValueError("risk fraction must be positive")
    if requested > risk_cap:
        return PositionSizeResult(0, False, ("risk_fraction_above_hard_cap",), 0)
    if account_equity == 0 or account_cash == 0 or bar_volume == 0:
        formula = _floor(account_equity * requested / per_share)
        return PositionSizeResult(0, False, ("zero_capacity",), formula)

    formula = _floor(account_equity * requested / per_share)
    liquidity = _floor(Decimal(bar_volume) * participation)
    concentration_shares = _floor(account_equity * concentration / trade_price)
    cash_shares = _floor(account_cash / trade_price)
    caps = {
        "formula": formula,
        "liquidity": liquidity,
        "concentration": concentration_shares,
        "cash": cash_shares,
    }
    shares = min(caps.values())
    binding = tuple(name for name, limit in caps.items() if limit == shares)
    return PositionSizeResult(shares, shares > 0, binding, formula)


def _floor(value: Decimal) -> int:
    return int(value.to_integral_value(rounding=ROUND_FLOOR))


def _non_negative(value: Decimal | str | int, name: str) -> Decimal:
    number = D(value)
    if number < 0:
        raise ValueError(f"{name} cannot be negative")
    return number
