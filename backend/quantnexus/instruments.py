"""Instrument master for NSE and BSE cash equities, indices, and ETFs.

Futures, options, and other leveraged contracts are rejected.
"""

from dataclasses import dataclass

_EXCHANGES = frozenset({"NSE", "BSE"})
_TYPES = frozenset({"EQUITY", "INDEX", "ETF"})


class InstrumentRejected(ValueError):
    pass


@dataclass(frozen=True)
class Instrument:
    symbol: str
    exchange: str
    instrument_type: str
    name: str
    tradable: bool
    isin: str | None = None
    currency: str = "INR"


class InstrumentMaster:
    def __init__(self) -> None:
        self._rows: dict[tuple[str, str], Instrument] = {}

    def register(
        self,
        symbol: str,
        exchange: str,
        instrument_type: str,
        name: str,
        *,
        tradable: bool | None = None,
        isin: str | None = None,
    ) -> Instrument:
        cleaned_symbol = symbol.strip().upper()
        cleaned_exchange = exchange.strip().upper()
        cleaned_type = instrument_type.strip().upper()
        if cleaned_exchange not in _EXCHANGES:
            raise InstrumentRejected("exchange must be NSE or BSE")
        if cleaned_type not in _TYPES:
            raise InstrumentRejected("derivatives and leverage products are out of scope")
        if not cleaned_symbol or any(token in cleaned_symbol for token in ("FUT", "OPT")):
            raise InstrumentRejected("symbol looks like a derivative contract")
        if cleaned_type == "INDEX":
            is_tradable = False if tradable is None else tradable
            if is_tradable:
                raise InstrumentRejected("an index is not a tradable cash instrument here")
        else:
            is_tradable = True if tradable is None else tradable
        if not name.strip():
            raise InstrumentRejected("name is required")
        instrument = Instrument(
            symbol=cleaned_symbol,
            exchange=cleaned_exchange,
            instrument_type=cleaned_type,
            name=name.strip(),
            tradable=is_tradable,
            isin=isin.strip() if isin else None,
            currency="INR",
        )
        self._rows[(cleaned_exchange, cleaned_symbol)] = instrument
        return instrument

    def get(self, exchange: str, symbol: str) -> Instrument | None:
        return self._rows.get((exchange.strip().upper(), symbol.strip().upper()))

    def list(self) -> list[Instrument]:
        return list(self._rows.values())
