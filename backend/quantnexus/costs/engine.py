"""Effective-dated transaction costs.

No statutory rate is built into this module. A schedule must carry its own
source note. If no schedule covers the trade date, costing fails closed.
Gross profit that disappears after costs is rejected. A passing sample is still
not a promise of profit.
"""

from dataclasses import dataclass
from datetime import date
from decimal import Decimal

from quantnexus.mathlib.money import D, MoneyTypeError


class RatesNotConfigured(Exception):
    """No unambiguous charge schedule is available for the trade date."""


class AmbiguousRates(RatesNotConfigured):
    """More than one schedule covers the trade date."""


@dataclass(frozen=True)
class ChargeSchedule:
    schedule_id: str
    effective_from: date
    effective_to: date | None
    source_note: str
    brokerage_rate: Decimal
    stt_rate: Decimal
    exchange_rate: Decimal
    sebi_rate: Decimal
    stamp_rate: Decimal
    gst_rate: Decimal
    spread_rate: Decimal
    slippage_rate: Decimal
    dp_flat: Decimal
    gst_base: tuple[str, ...]
    stt_sides: tuple[str, ...]
    stamp_sides: tuple[str, ...]
    dp_sides: tuple[str, ...]
    is_fixture: bool

    def __post_init__(self) -> None:
        if not self.source_note.strip():
            raise ValueError("a charge schedule requires a source note")
        for name in (
            "brokerage_rate",
            "stt_rate",
            "exchange_rate",
            "sebi_rate",
            "stamp_rate",
            "gst_rate",
            "spread_rate",
            "slippage_rate",
            "dp_flat",
        ):
            number = D(getattr(self, name))
            if number < 0:
                raise ValueError(f"{name} cannot be negative")
            object.__setattr__(self, name, number)
        known = {"brokerage", "exchange", "sebi", "stt", "stamp"}
        unknown = set(self.gst_base) - known
        if unknown:
            raise ValueError(f"unknown GST base components: {sorted(unknown)}")


@dataclass(frozen=True)
class CostBreakdown:
    brokerage: Decimal
    stt: Decimal
    exchange: Decimal
    sebi: Decimal
    stamp: Decimal
    gst: Decimal
    dp: Decimal
    spread: Decimal
    slippage: Decimal
    total: Decimal
    schedule_id: str
    fixture: bool

    def as_dict(self) -> dict[str, str | bool]:
        payload: dict[str, str | bool] = {
            name: format(getattr(self, name), "f")
            for name in (
                "brokerage",
                "stt",
                "exchange",
                "sebi",
                "stamp",
                "gst",
                "dp",
                "spread",
                "slippage",
                "total",
            )
        }
        payload["schedule_id"] = self.schedule_id
        payload["fixture"] = self.fixture
        return payload


def select_schedule(schedules: list[ChargeSchedule], on: date) -> ChargeSchedule:
    matches = [
        schedule
        for schedule in schedules
        if schedule.effective_from <= on
        and (schedule.effective_to is None or on <= schedule.effective_to)
    ]
    if not matches:
        raise RatesNotConfigured(
            "no charge schedule covers this date; official or broker rates must be supplied"
        )
    if len(matches) > 1:
        raise AmbiguousRates("more than one charge schedule covers this date")
    return matches[0]


def cost_of_fill(
    schedule: ChargeSchedule,
    *,
    side: str,
    quantity: int,
    price: Decimal | str | int,
) -> CostBreakdown:
    if side not in {"BUY", "SELL"}:
        raise ValueError("side must be BUY or SELL")
    if isinstance(quantity, bool) or not isinstance(quantity, int) or quantity <= 0:
        raise ValueError("quantity must be a positive whole number")
    try:
        trade_price = D(price)
    except MoneyTypeError as exc:
        raise ValueError("price must be an exact decimal") from exc
    if trade_price <= 0:
        raise ValueError("price must be positive")
    turnover = trade_price * Decimal(quantity)
    brokerage = turnover * schedule.brokerage_rate
    stt = turnover * schedule.stt_rate if side in schedule.stt_sides else Decimal(0)
    exchange = turnover * schedule.exchange_rate
    sebi = turnover * schedule.sebi_rate
    stamp = turnover * schedule.stamp_rate if side in schedule.stamp_sides else Decimal(0)
    dp = schedule.dp_flat if side in schedule.dp_sides else Decimal(0)
    components = {
        "brokerage": brokerage,
        "exchange": exchange,
        "sebi": sebi,
        "stt": stt,
        "stamp": stamp,
    }
    gst_base = sum((components[name] for name in schedule.gst_base), Decimal(0))
    gst = gst_base * schedule.gst_rate
    spread = turnover * schedule.spread_rate
    slippage = turnover * schedule.slippage_rate
    total = brokerage + stt + exchange + sebi + stamp + gst + dp + spread + slippage
    return CostBreakdown(
        brokerage=brokerage,
        stt=stt,
        exchange=exchange,
        sebi=sebi,
        stamp=stamp,
        gst=gst,
        dp=dp,
        spread=spread,
        slippage=slippage,
        total=total,
        schedule_id=schedule.schedule_id,
        fixture=schedule.is_fixture,
    )


def net_of_costs(gross: Decimal | str | int, total_costs: Decimal | str | int) -> Decimal:
    return D(gross) - D(total_costs)


@dataclass(frozen=True)
class AfterCostJudgement:
    disposition: str
    profit_claim: bool
    note: str


def judge_after_costs(
    gross: Decimal | str | int,
    net: Decimal | str | int,
    sample_size: int,
    min_samples: int = 30,
) -> AfterCostJudgement:
    """Reject a sample that is positive before costs and not positive after them.

    Every other sample is described without a profit claim. profit_claim is
    always False in this deployment.
    """

    gross_pnl = D(gross)
    net_pnl = D(net)
    note = "This describes one sample. It is not a promise of profit."
    if gross_pnl > 0 and net_pnl <= 0:
        return AfterCostJudgement("rejected_unprofitable_net", False, note)
    if sample_size < min_samples:
        return AfterCostJudgement("inconclusive", False, note)
    if net_pnl > 0:
        return AfterCostJudgement("observed_net_positive", False, note)
    if net_pnl < 0:
        return AfterCostJudgement("observed_net_negative", False, note)
    return AfterCostJudgement("inconclusive", False, note)
