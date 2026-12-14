"""Long-only SMA cross. A specification, not a tested edge."""

from decimal import Decimal

from quantnexus.strategies.base import Bar, Signal, StrategyMetadata


class SmaTrendStrategy:
    def __init__(self, fast: int = 10, slow: int = 30) -> None:
        if fast < 2 or slow <= fast:
            raise ValueError("SMA windows must satisfy 2 <= fast < slow")
        self.fast = fast
        self.slow = slow
        self.metadata = StrategyMetadata(
            name="sma_trend_long",
            source="Original specification written for this repository.",
            hypothesis=(
                "A shorter simple average crossing above a longer one may coincide "
                "with upward drift in the sampled closes. This is a hypothesis, not a result."
            ),
            rules=(
                "Long-only NSE/BSE cash equity or ETF. At the close of bar t, compute "
                f"SMA({fast}) and SMA({slow}) from closes up to and including t. "
                "Enter long on the next bar's open when the fast average moves from "
                "less than or equal to the slow average to above it. Exit on the next "
                "bar's open when the fast average moves from greater than or equal to "
                "the slow average to below it. One position. No shorts. No averaging down."
            ),
            status="specified",
            validation="unvalidated",
            parameters={"fast": fast, "slow": slow, "side": "long_only"},
        )

    def generate(self, bars: list[Bar]) -> list[Signal]:
        closes = [bar.close for bar in bars]
        signals: list[Signal] = []
        in_position = False
        previous_fast: Decimal | None = None
        previous_slow: Decimal | None = None
        for index in range(len(bars)):
            if index + 1 < self.slow:
                continue
            fast = _mean(closes[index + 1 - self.fast : index + 1])
            slow = _mean(closes[index + 1 - self.slow : index + 1])
            if previous_fast is not None and previous_slow is not None:
                if previous_fast <= previous_slow and fast > slow and not in_position:
                    signals.append(Signal(index, "ENTER_LONG", "sma_cross_up"))
                    in_position = True
                elif previous_fast >= previous_slow and fast < slow and in_position:
                    signals.append(Signal(index, "EXIT_LONG", "sma_cross_down"))
                    in_position = False
            previous_fast = fast
            previous_slow = slow
        return signals


def _mean(values: list[Decimal]) -> Decimal:
    return sum(values, Decimal(0)) / Decimal(len(values))
