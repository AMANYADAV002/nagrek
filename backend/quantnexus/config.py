"""Environment-backed settings.

Live trading defaults off. A true flag still does not wire a broker; see
LIVE_BROKER_WIRED in the paper broker. Risk limits can be tightened through
the environment and cannot be loosened past the hard caps enforced by
Risk Guardian.
"""

from decimal import Decimal
from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="QUANTNEXUS_",
        extra="ignore",
    )

    live_trading_enabled: bool = False
    kill_switch: bool = False
    mode: str = "paper"
    database_url: str = (
        "postgresql+psycopg://quantnexus:quantnexus_local_dev_only@127.0.0.1:5432/quantnexus"
    )
    risk_per_trade: Decimal = Field(default=Decimal("0.0025"))
    daily_loss_limit: Decimal = Field(default=Decimal("0.01"))
    weekly_loss_limit: Decimal = Field(default=Decimal("0.02"))
    max_aggregate_open_planned_risk: Decimal = Field(default=Decimal("0.01"))
    stale_data_seconds: int = 180
    cors_origins: str = "http://127.0.0.1:3010,http://localhost:3010"

    @property
    def effective_mode(self) -> str:
        """Orders stay on the paper path. Research is the other allowed label."""

        if self.mode == "research":
            return "research"
        return "paper"


@lru_cache
def get_settings() -> Settings:
    return Settings()


def reset_settings_cache() -> None:
    get_settings.cache_clear()


def public_database_view(url: str) -> dict[str, str | None]:
    """Dialect only. User, password, host, and database name are omitted."""

    dialect = url.split(":", 1)[0]
    if "+" in dialect:
        dialect = dialect.split("+", 1)[0]
    return {"dialect": dialect, "password": None}
