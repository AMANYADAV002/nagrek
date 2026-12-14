"""Fill signals on the next bar's open and subtract a supplied cost schedule.

Unlabeled bars are refused. Open positions are not marked to an invented price.
"""

from dataclasses import dataclass, field
from decimal import Decimal

from quantnexus.costs.engine import ChargeSchedule, cost_of_fill, judge_after_costs, select_schedule
from quantnexus.strategies.base import Bar, Signal
from quantnexus.strategies.fixtures import SYNTHETIC_DISCLAIMER


@dataclass
class StrategyRun:
    strategy: str
    synthetic: bool
    signals: list[Signal]
    fills: list[dict]
    gross_pnl: Decimal
    costs: Decimal
    net_pnl: Decimal
    round_trips: int
    disposition: str
    profit_claim: bool
    note: str
    schedule_id: str
    fixture_rates: bool
    open_quantity: int
    unrealized_pnl: None = None
    warnings: list[str] = field(default_factory=list)


def run_strategy(
    strategy,
    bars: list[Bar],
    schedules: list[ChargeSchedule] | ChargeSchedule,
    quantity: int = 1,
) -> StrategyRun:
    if isinstance(quantity, bool) or not isinstance(quantity, int) or quantity <= 0:
        raise ValueError("quantity must be a positive whole number")
    if not bars:
        raise ValueError("no bars")
    if not all(bar.synthetic for bar in bars):
        raise ValueError("this milestone refuses unlabeled bars")
    schedule_list = [schedules] if isinstance(schedules, ChargeSchedule) else list(schedules)
    signals = list(strategy.generate(bars))
    by_index: dict[int, Signal] = {}
    for signal in signals:
        by_index[signal.bar_index] = signal
    position = 0
    entry: Decimal | None = None
    gross = Decimal(0)
    costs = Decimal(0)
    trips = 0
    fills: list[dict] = []
    warnings: list[str] = []
    pending: Signal | None = None
    for index, bar in enumerate(bars):
        if pending is not None and pending.bar_index == index - 1:
            schedule = select_schedule(schedule_list, bar.trade_date)
            side = "BUY" if pending.action == "ENTER_LONG" else "SELL"
            breakdown = cost_of_fill(schedule, side=side, quantity=quantity, price=bar.open)
            costs += breakdown.total
            fills.append(
                {
                    "bar_index": index,
                    "action": pending.action,
                    "price": format(bar.open, "f"),
                    "quantity": quantity,
                    "costs": format(breakdown.total, "f"),
                }
            )
            if pending.action == "ENTER_LONG":
                position = quantity
                entry = bar.open
            elif pending.action == "EXIT_LONG" and entry is not None and position > 0:
                gross += (bar.open - entry) * Decimal(quantity)
                position = 0
                entry = None
                trips += 1
            pending = None
        signal = by_index.get(index)
        if signal is None:
            continue
        if index + 1 >= len(bars):
            warnings.append("signal on the final bar was not filled; no price was invented")
            continue
        if signal.action == "ENTER_LONG" and position == 0 and pending is None:
            pending = signal
        elif signal.action == "EXIT_LONG" and position > 0 and pending is None:
            pending = signal
    judgement = judge_after_costs(gross, gross - costs, trips)
    return StrategyRun(
        strategy=strategy.metadata.name,
        synthetic=True,
        signals=signals,
        fills=fills,
        gross_pnl=gross,
        costs=costs,
        net_pnl=gross - costs,
        round_trips=trips,
        disposition=judgement.disposition,
        profit_claim=False,
        note=f"{SYNTHETIC_DISCLAIMER} {judgement.note}",
        schedule_id=schedule_list[0].schedule_id,
        fixture_rates=all(item.is_fixture for item in schedule_list),
        open_quantity=position,
        unrealized_pnl=None,
        warnings=warnings,
    )
