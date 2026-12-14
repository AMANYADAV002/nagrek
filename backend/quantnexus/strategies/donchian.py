"""Long-only Donchian breakout. A specification, not a tested edge."""

from quantnexus.strategies.base import Bar, Signal, StrategyMetadata


class DonchianBreakoutStrategy:
    def __init__(self, entry_lookback: int = 20, exit_lookback: int = 10) -> None:
        if entry_lookback < 2 or exit_lookback < 2:
            raise ValueError("Donchian lookbacks must be at least 2")
        self.entry_lookback = entry_lookback
        self.exit_lookback = exit_lookback
        self.metadata = StrategyMetadata(
            name="donchian_breakout_long",
            source="Original specification written for this repository.",
            hypothesis=(
                "A close above the prior entry-window high may continue, and a close "
                "below the prior exit-window low may end that move. This is a hypothesis, "
                "not a result."
            ),
            rules=(
                f"Long-only. At the close of bar t, compare that close with the highest "
                f"high of the previous {entry_lookback} bars, excluding t. Enter on the "
                f"next bar's open when the close is strictly above that prior high. Exit "
                f"on the next bar's open when the close is strictly below the lowest low "
                f"of the previous {exit_lookback} bars, excluding t. One position. No shorts."
            ),
            status="specified",
            validation="unvalidated",
            parameters={
                "entry_lookback": entry_lookback,
                "exit_lookback": exit_lookback,
                "side": "long_only",
            },
        )

    def generate(self, bars: list[Bar]) -> list[Signal]:
        signals: list[Signal] = []
        in_position = False
        for index in range(len(bars)):
            if not in_position and index >= self.entry_lookback:
                prior_high = max(bar.high for bar in bars[index - self.entry_lookback : index])
                if bars[index].close > prior_high:
                    signals.append(Signal(index, "ENTER_LONG", "donchian_breakout"))
                    in_position = True
                    continue
            if in_position and index >= self.exit_lookback:
                prior_low = min(bar.low for bar in bars[index - self.exit_lookback : index])
                if bars[index].close < prior_low:
                    signals.append(Signal(index, "EXIT_LONG", "donchian_exit"))
                    in_position = False
        return signals
