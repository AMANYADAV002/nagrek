from datetime import datetime, timezone
from decimal import Decimal
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, inspect
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from quantnexus.models import (
    AuditEventRow,
    BarRow,
    Base,
    ConceptRecordRow,
    FillRow,
    InstrumentRow,
    OrderRow,
    PortfolioAccountRow,
    PortfolioPositionRow,
    SignalRow,
)


def test_sqlite_round_trip_keeps_decimals_and_blocks_live_and_derivatives(tmp_path: Path):
    engine = create_engine(f"sqlite+pysqlite:///{tmp_path}/books.sqlite")
    Base.metadata.create_all(engine)
    now = datetime(2026, 6, 15, 4, 0, tzinfo=timezone.utc)
    with Session(engine) as session:
        instrument = InstrumentRow(
            exchange="NSE",
            symbol="RELIANCE",
            name="Reliance Industries",
            instrument_type="EQUITY",
            currency="INR",
            tradable=True,
        )
        session.add(instrument)
        session.flush()
        session.add(
            BarRow(
                instrument_id=instrument.id,
                timeframe="1d",
                bar_time=now,
                open=Decimal("100.500000"),
                high=Decimal("101"),
                low=Decimal("99"),
                close=Decimal("100.25"),
                volume=1000,
                source="synthetic",
                synthetic=True,
            )
        )
        session.add(
            SignalRow(
                strategy_name="sma_trend_long",
                instrument_id=instrument.id,
                symbol="RELIANCE",
                bar_time=now,
                action="ENTER_LONG",
                reason="test",
            )
        )
        order = OrderRow(
            client_order_id="paper-1",
            state="ACKNOWLEDGED",
            mode="paper",
            side="BUY",
            symbol="RELIANCE",
            instrument_id=instrument.id,
            quantity=10,
            filled_quantity=0,
            limit_price=Decimal("100.25"),
            rejection_reason=None,
            synthetic_data=True,
            created_at=now,
        )
        session.add(order)
        session.flush()
        session.add(
            FillRow(
                order_id=order.id,
                quantity=4,
                price=Decimal("100.25"),
                fees=Decimal("1.50"),
                filled_at=now,
            )
        )
        account = PortfolioAccountRow(
            name="primary",
            starting_cash=Decimal("1000000.0000"),
            cash=Decimal("998997.5000"),
            fees=Decimal("1.5000"),
            realized_gross=Decimal("0"),
            reconciliation_status="ok",
        )
        session.add(account)
        session.flush()
        session.add(
            PortfolioPositionRow(
                account_id=account.id,
                symbol="RELIANCE",
                quantity=4,
                average_cost=Decimal("100.25"),
            )
        )
        session.add(
            AuditEventRow(
                event_time=now,
                action="paper_order",
                entity_type="order",
                entity_id="paper-1",
                payload_json="{}",
                prev_hash="GENESIS",
                event_hash="abc",
            )
        )
        session.add(
            ConceptRecordRow(
                title="Short note",
                source="Original",
                concept="A short original concept.",
                tags="research",
                origin_filename="note.md",
                content_sha256="a" * 64,
                created_at=now,
            )
        )
        session.commit()
    with Session(engine) as session:
        bar = session.query(BarRow).one()
        assert bar.close == Decimal("100.25")
        assert bar.synthetic is True
        fill = session.query(FillRow).one()
        assert fill.fees == Decimal("1.50")
        with pytest.raises(IntegrityError):
            session.add(
                OrderRow(
                    client_order_id="live-1",
                    state="CREATED",
                    mode="live",
                    side="BUY",
                    symbol="RELIANCE",
                    quantity=1,
                    filled_quantity=0,
                    limit_price=Decimal(1),
                    synthetic_data=False,
                    created_at=now,
                )
            )
            session.commit()
        session.rollback()
        with pytest.raises(IntegrityError):
            session.add(
                InstrumentRow(
                    exchange="NSE",
                    symbol="NIFTYFUT",
                    name="Future",
                    instrument_type="FUTURE",
                    currency="INR",
                    tradable=True,
                )
            )
            session.commit()


def test_alembic_upgrade_matches_model_tables(tmp_path: Path):
    database = tmp_path / "migrated.sqlite"
    url = f"sqlite+pysqlite:///{database}"
    backend = Path(__file__).resolve().parents[1]
    config = Config(str(backend / "alembic.ini"))
    config.set_main_option("script_location", str(backend / "alembic"))
    config.set_main_option("sqlalchemy.url", url)
    command.upgrade(config, "head")
    engine = create_engine(url)
    inspector = inspect(engine)
    existing = set(inspector.get_table_names())
    for name, table in Base.metadata.tables.items():
        assert name in existing
        database_columns = {column["name"] for column in inspector.get_columns(name)}
        model_columns = {column.name for column in table.columns}
        assert database_columns == model_columns
