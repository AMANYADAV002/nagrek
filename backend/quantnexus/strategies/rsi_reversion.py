"""Long-only RSI mean reversion. A specification, not a tested edge."""

from decimal import Decimal

from quantnexus.mathlib.indicators import rsi
from quantnexus.strategies.base import Bar, Signal, StrategyMetadata


class RsiMeanReversionStrategy:
    def __init__(
        self,
        period: int = 14,
        entry: Decimal | str | int = Decimal("30"),
        exit: Decimal | str | int = Decimal("50"),
    ) -> None:
        if period < 2:
            raise ValueError("RSI period must be at least 2")
        if isinstance(entry, float) or isinstance(exit, float):
            raise ValueError("RSI thresholds must be exact decimals")
        entry_level = entry if isinstance(entry, Decimal) else Decimal(str(entry))
        exit_level = exit if isinstance(exit, Decimal) else Decimal(str(exit))
        if not Decimal(0) < entry_level < exit_level < Decimal(100):
            raise ValueError("RSI entry must be below the exit, both inside (0, 100)")
        self.period = period
        self.entry = entry_level
        self.exit = exit_level
        self.metadata = StrategyMetadata(
            name="rsi_mean_reversion_long",
            source="Original specification written for this repository.",
            hypothesis=(
                "A long cash position entered after RSI falls through the entry level "
                "and exited after it rises through the exit level may buy weakness. "
                "This is a hypothesis, not a result."
            ),
            rules=(
                f"Long-only. Wilder RSI({period}) uses closes up to and including bar t. "
                f"Enter on the next bar's open when RSI crosses from at or above {entry_level} "
                f"to below {entry_level}. Exit on the next bar's open when RSI crosses from "
                f"at or below {exit_level} to above {exit_level}. One position. No shorts. "
                "If average loss is zero, the RSI function uses its defined zero-loss edge "
                "instead of dividing by zero."
            ),
            status="specified",
            validation="unvalidated",
            parameters={
                "period": period,
                "entry": format(entry_level, "f"),
                "exit": format(exit_level, "f"),
                "side": "long_only",
            },
        )

    def generate(self, bars: list[Bar]) -> list[Signal]:
        values = rsi([bar.close for bar in bars], self.period)
        signals: list[Signal] = []
        in_position = False
        previous: Decimal | None = None
        for index, value in enumerate(values):
            if value is None:
                continue
            if previous is not None:
                if previous >= self.entry and value < self.entry and not in_position:
                    signals.append(Signal(index, "ENTER_LONG", "rsi_cross_below_entry"))
                    in_position = True
                elif previous <= self.exit and value > self.exit and in_position:
                    signals.append(Signal(index, "EXIT_LONG", "rsi_cross_above_exit"))
                    in_position = False
            previous = value
        return signals
