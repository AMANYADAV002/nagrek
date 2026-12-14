"""Exact decimal conversion. Float and bool are refused."""

from decimal import Decimal


class MoneyTypeError(TypeError):
    """Raised when a monetary input is not an exact decimal source."""


def D(value: Decimal | str | int) -> Decimal:
    """Convert an exact value to Decimal.

    Accepted: Decimal, int (not bool), and decimal strings.
    Rejected: float, bool, and non-finite decimals.
    """

    if isinstance(value, bool) or isinstance(value, float):
        raise MoneyTypeError("float and bool are not allowed; use Decimal or a decimal string")
    if isinstance(value, Decimal):
        number = value
    elif isinstance(value, int):
        number = Decimal(value)
    elif isinstance(value, str):
        number = Decimal(value)
    else:
        raise MoneyTypeError(f"unsupported numeric type: {type(value).__name__}")
    if not number.is_finite():
        raise MoneyTypeError("non-finite decimal is not allowed")
    return number


def positive_decimal(value: Decimal | str | int, name: str = "value") -> Decimal:
    number = D(value)
    if number <= 0:
        raise ValueError(f"{name} must be positive")
    return number
