"""Arbitrary fixture rates for tests.

These numbers are not NSE, BSE, SEBI, state stamp, or broker tariffs.
They are round test inputs. Do not copy them into a live estimate.
Official and broker schedules must be loaded by the operator, with dates.
"""

from datetime import date
from decimal import Decimal

from quantnexus.costs.engine import ChargeSchedule

FIXTURE_SOURCE_NOTE = (
    "FIXTURE RATES for tests only. Not statutory. Not a broker tariff. "
    "Official and broker sources must be supplied before any real cost estimate."
)


def fixture_schedule() -> ChargeSchedule:
    return ChargeSchedule(
        schedule_id="fixture-not-statutory",
        effective_from=date(2024, 1, 1),
        effective_to=None,
        source_note=FIXTURE_SOURCE_NOTE,
        brokerage_rate=Decimal("0.001"),
        stt_rate=Decimal("0.002"),
        exchange_rate=Decimal("0.005"),
        sebi_rate=Decimal("0.001"),
        stamp_rate=Decimal("0.004"),
        gst_rate=Decimal("0.10"),
        spread_rate=Decimal("0.002"),
        slippage_rate=Decimal("0.003"),
        dp_flat=Decimal("1"),
        gst_base=("brokerage", "exchange", "sebi"),
        stt_sides=("SELL",),
        stamp_sides=("BUY",),
        dp_sides=("SELL",),
        is_fixture=True,
    )
