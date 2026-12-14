"""Strategy metadata. Status in this milestone is specification, not approval."""

from dataclasses import dataclass
from datetime import date
from decimal import Decimal


@dataclass(frozen=True)
class Bar:
    trade_date: date
    open: Decimal
    high: Decimal
    low: Decimal
    close: Decimal
    volume: int
    synthetic: bool = False
    symbol: str = "SYNTHETIC"

    def __post_init__(self) -> None:
        object.__setattr__(self, "open", _price(self.open, "open"))
        object.__setattr__(self, "high", _price(self.high, "high"))
        object.__setattr__(self, "low", _price(self.low, "low"))
        object.__setattr__(self, "close", _price(self.close, "close"))
        if self.high < max(self.open, self.close) or self.low > min(self.open, self.close):
            raise ValueError("bar high/low is inconsistent with open/close")
        if isinstance(self.volume, bool) or not isinstance(self.volume, int) or self.volume < 0:
            raise ValueError("volume must be a non-negative integer")
        if not isinstance(self.synthetic, bool):
            raise ValueError("synthetic must be a boolean")


def _price(value, name: str) -> Decimal:
    from quantnexus.mathlib.money import D

    number = D(value)
    if number <= 0:
        raise ValueError(f"{name} must be positive")
    return number


@dataclass(frozen=True)
class Signal:
    bar_index: int
    action: str
    reason: str


@dataclass(frozen=True)
class StrategyMetadata:
    name: str
    source: str
    hypothesis: str
    rules: str
    status: str
    validation: str
    parameters: dict
