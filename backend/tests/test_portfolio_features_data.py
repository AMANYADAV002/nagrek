from datetime import datetime, timedelta, timezone
from decimal import Decimal
from pathlib import Path

import pytest

from quantnexus.data.offline import OfflineBarStore, load_ohlcv_csv
from quantnexus.features.pit import rolling_mean_at
from quantnexus.instruments import InstrumentMaster, InstrumentRejected
from quantnexus.mathlib.indicators import zscore_at
from quantnexus.portfolio.accounting import Ledger
from quantnexus.research.ingest import MAX_CONCEPT_CHARS, ingest_text
import quantnexus.data.offline as offline


def test_ledger_average_cost_and_reconciliation():
    ledger = Ledger.open("100000")
    ledger.buy("RELIANCE", 10, Decimal(100))
    ledger.buy("RELIANCE", 10, Decimal(130))
    assert ledger.positions["RELIANCE"].average_cost == Decimal(115)
    ledger.sell("RELIANCE", 5, Decimal(130), Decimal(1))
    assert ledger.positions["RELIANCE"].quantity == 15
    assert ledger.positions["RELIANCE"].average_cost == Decimal(115)
    assert ledger.identity_delta() == Decimal(0)
    report = ledger.reconcile()
    assert report.status == "ok"
    assert report.delta == Decimal(0)
    ledger.cash += Decimal(1)
    broken = ledger.reconcile()
    assert broken.status == "unresolved"
    with pytest.raises(ValueError):
        Ledger.open("100").buy("RELIANCE", 1, 1.5)
    with pytest.raises(ValueError):
        Ledger.open("100").sell("RELIANCE", 1, Decimal(10))


def test_feature_at_t_ignores_t_plus_one():
    values = [Decimal(index) for index in range(10)]
    tampered = values.copy()
    tampered[6] = Decimal("1000")
    assert rolling_mean_at(values, 5, 3) == rolling_mean_at(tampered, 5, 3)
    assert rolling_mean_at(values, 5, 3) == Decimal(4)

    def leaky(series, index, window):
        return sum(series[index : index + window], Decimal(0)) / Decimal(window)

    assert leaky(values, 5, 3) != leaky(tampered, 5, 3)
    assert zscore_at(values, 5, 3) == zscore_at(tampered, 5, 3)


def test_offline_csv_does_not_invent_rows_or_use_the_network(tmp_path: Path):
    source = Path(offline.__file__).read_text(encoding="utf-8")
    for banned in ("import socket", "import httpx", "import requests", "import urllib", "from urllib"):
        assert banned not in source
    missing, errors = load_ohlcv_csv(tmp_path / "absent.csv")
    assert missing == []
    assert errors
    csv_path = tmp_path / "bars.csv"
    csv_path.write_text(
        "symbol,exchange,bar_time,open,high,low,close,volume,synthetic,source\n"
        "SYNTH,NSE,2024-01-02T09:15:00+05:30,10,11,9,10.5,1000,true,local-csv\n"
        "SYNTH,NSE,2024-01-02T09:16:00+05:30,10,11,9,,1000,true,local-csv\n",
        encoding="utf-8",
    )
    bars, row_errors = load_ohlcv_csv(csv_path)
    assert len(bars) == 1
    assert bars[0].synthetic is True
    assert bars[0].close == Decimal("10.5")
    assert row_errors
    store = OfflineBarStore()
    assert store.requires_network is False
    store.add(bars[0])
    assert store.get_bars("synth")[0].source == "local-csv"
    assert store.get_bars("missing") == []


def test_instrument_master_rejects_derivatives():
    master = InstrumentMaster()
    equity = master.register("reliance", "nse", "equity", "Reliance Industries")
    assert equity.tradable is True
    assert equity.exchange == "NSE"
    index = master.register("NIFTY 50", "NSE", "INDEX", "Nifty 50")
    assert index.tradable is False
    with pytest.raises(InstrumentRejected):
        master.register("NIFTY25DECFUT", "NSE", "EQUITY", "Future")
    with pytest.raises(InstrumentRejected):
        master.register("NIFTY", "NSE", "FUTURE", "Future")
    with pytest.raises(InstrumentRejected):
        master.register("NIFTY", "NFO", "INDEX", "Index")


def test_research_ingest_keeps_short_notes_and_drops_long_text():
    note = ingest_text(
        "title: Opening filter\n"
        "source: Original note, 2026\n"
        "concept: A hypothesis about the first cash-session range. Not a result.\n"
        "tags: cash, research\n",
        "note.md",
    )
    assert len(note.stored) == 1
    assert note.stored[0].concept.startswith("A hypothesis")
    again = ingest_text(
        "title: Opening filter\nsource: Original note, 2026\n"
        "concept: A hypothesis about the first cash-session range. Not a result.\n",
        "note.md",
    )
    assert again.stored[0].content_sha256 == note.stored[0].content_sha256
    long_text = "x" * (MAX_CONCEPT_CHARS + 1)
    rejected = ingest_text(
        f"title: Too long\nsource: Somewhere\nconcept: {long_text}\n",
        "chapter.txt",
    )
    assert rejected.stored == []
    assert rejected.rejected
    csv_note = ingest_text(
        "title,source,concept,tags\n"
        "Range,Original note,Short original concept.,research\n",
        "notes.csv",
    )
    assert len(csv_note.stored) == 1
    pdf = ingest_text("not stored", "book.pdf")
    assert pdf.stored == []
    assert "PDF" in pdf.rejected[0]


def test_timezone_helper_is_available():
    assert datetime.now(timezone.utc) - timedelta(0)
