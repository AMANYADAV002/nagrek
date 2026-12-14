"""Local bar store and CSV reader. No sockets, no HTTP client."""

import csv
import io
from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal, InvalidOperation
from pathlib import Path

from quantnexus.mathlib.money import D, MoneyTypeError


@dataclass(frozen=True)
class StoredBar:
    symbol: str
    exchange: str
    bar_time: datetime
    open: Decimal
    high: Decimal
    low: Decimal
    close: Decimal
    volume: int
    synthetic: bool
    source: str


class OfflineBarStore:
    """Bars the process already holds. requires_network is always False."""

    name = "offline"
    requires_network = False

    def __init__(self) -> None:
        self._bars: list[StoredBar] = []

    def add(self, bar: StoredBar) -> None:
        self._bars.append(bar)

    def get_bars(
        self,
        symbol: str,
        start: str | None = None,
        end: str | None = None,
    ) -> list[StoredBar]:
        key = symbol.strip().upper()
        found = [bar for bar in self._bars if bar.symbol == key]
        if start is not None:
            found = [bar for bar in found if bar.bar_time.isoformat() >= start]
        if end is not None:
            found = [bar for bar in found if bar.bar_time.isoformat() <= end]
        return sorted(found, key=lambda bar: bar.bar_time)

    def latest(self, symbol: str) -> StoredBar | None:
        bars = self.get_bars(symbol)
        if not bars:
            return None
        return bars[-1]


def load_ohlcv_csv(path: Path) -> tuple[list[StoredBar], list[str]]:
    """Read a user-supplied CSV. Missing files yield no bars and an error string.

    Required columns: symbol, exchange, bar_time, open, high, low, close, volume.
    Optional: synthetic (true/false), source. Nothing is downloaded.
    """

    if not path.is_file():
        return [], [f"local file is missing: {path.name}"]
    return parse_ohlcv_csv(path.read_text(encoding="utf-8"))


def parse_ohlcv_csv(text: str) -> tuple[list[StoredBar], list[str]]:
    stored: list[StoredBar] = []
    errors: list[str] = []
    reader = csv.DictReader(io.StringIO(text))
    required = {"symbol", "exchange", "bar_time", "open", "high", "low", "close", "volume"}
    if reader.fieldnames is None or not required <= set(reader.fieldnames):
        return [], ["CSV is missing required columns"]
    for line_number, row in enumerate(reader, start=2):
        try:
            stored.append(_row_to_bar(row))
        except (ValueError, InvalidOperation, MoneyTypeError) as exc:
            errors.append(f"line {line_number}: {exc}")
    return stored, errors


def _row_to_bar(row: dict[str, str]) -> StoredBar:
    synthetic_raw = (row.get("synthetic") or "false").strip().lower()
    if synthetic_raw not in {"true", "false"}:
        raise ValueError("synthetic must be true or false")
    volume = int(row["volume"])
    if volume < 0:
        raise ValueError("volume cannot be negative")
    return StoredBar(
        symbol=row["symbol"].strip().upper(),
        exchange=row["exchange"].strip().upper(),
        bar_time=datetime.fromisoformat(row["bar_time"]),
        open=D(row["open"]),
        high=D(row["high"]),
        low=D(row["low"]),
        close=D(row["close"]),
        volume=volume,
        synthetic=synthetic_raw == "true",
        source=(row.get("source") or "local-csv").strip(),
    )
