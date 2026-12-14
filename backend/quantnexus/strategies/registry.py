from quantnexus.strategies.base import StrategyMetadata
from quantnexus.strategies.donchian import DonchianBreakoutStrategy
from quantnexus.strategies.rsi_reversion import RsiMeanReversionStrategy
from quantnexus.strategies.sma_trend import SmaTrendStrategy


class StrategyRegistry:
    def __init__(self) -> None:
        self._strategies = {}

    def register(self, strategy) -> None:
        self._strategies[strategy.metadata.name] = strategy

    def get(self, name: str):
        return self._strategies[name]

    def list(self) -> list[StrategyMetadata]:
        return [strategy.metadata for strategy in self._strategies.values()]


def default_registry() -> StrategyRegistry:
    registry = StrategyRegistry()
    registry.register(SmaTrendStrategy())
    registry.register(RsiMeanReversionStrategy())
    registry.register(DonchianBreakoutStrategy())
    return registry
