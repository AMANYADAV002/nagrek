"""Event-driven backtest on labeled bars.

Signals are read from bars known at the close. A fill, if the risk service
approves it, is the next bar's open. Costs come from the supplied schedule.
Gross and net are Decimal. A missing or unavailable risk service sends no
orders. An order the guardian rejects is not filled. Nothing is promoted.
"""

from dataclasses import dataclass
from datetime import datetime, time, timezone
from decimal import Decimal

from quantnexus.costs.engine import (
    ChargeSchedule,
    RatesNotConfigured,
    cost_of_fill,
    judge_after_costs,
    select_schedule,
)
from quantnexus.portfolio.accounting import Ledger
from quantnexus.regime.classifier import classify_regime, orders_for_regime
from quantnexus.risk.guardian import gate_order
from quantnexus.risk.policy import AccountState, OrderIntent, PositionSnap
from quantnexus.strategies.base import Bar, Signal
from quantnexus.strategies.fixtures import SIMULATION_LABEL, SYNTHETIC_DISCLAIMER


@dataclass(frozen=True)
class BacktestFill:
    bar_index: int
    side: str
    quantity: int
    price: Decimal
    costs: Decimal


@dataclass(frozen=True)
class RejectedOrder:
    bar_index: int
    side: str
    quantity: int
    reasons: tuple[str, ...]


@dataclass
class _Pending:
    signal: Signal
    intent: OrderIntent


@dataclass
class BacktestResult:
    strategy: str
    seed: int
    synthetic: bool
    label: str
    fills: tuple[BacktestFill, ...]
    rejected_orders: tuple[RejectedOrder, ...]
    gross_pnl: Decimal
    costs: Decimal
    net_pnl: Decimal
    round_trips: int
    disposition: str
    profit_claim: bool
    promoted: bool
    promotion: str
    fail_closed: bool
    regime: str
    regime_confidence: Decimal
    abstained: bool
    disclaimer: str
    note: str


def run_backtest(
    strategy,
    bars: list[Bar],
    schedules: list[ChargeSchedule] | ChargeSchedule,
    guardian,
    *,
    seed: int,
    quantity: int = 1,
    risk_per_share: Decimal | str | int = Decimal("1"),
    starting_cash: Decimal | str | int = Decimal("1000000"),
) -> BacktestResult:
    if isinstance(seed, bool) or not isinstance(seed, int) or seed < 0:
        raise ValueError("seed must be a non-negative int")
    if isinstance(quantity, bool) or not isinstance(quantity, int) or quantity <= 0:
        raise ValueError("quantity must be a positive whole number")
    if not bars:
        raise ValueError("no bars")
    if not all(bar.synthetic for bar in bars):
        raise ValueError("this milestone refuses unlabeled bars")
    per_share = _money(risk_per_share, "risk_per_share")
    if per_share <= 0:
        raise ValueError("risk_per_share must be positive")
    schedule_list = [schedules] if isinstance(schedules, ChargeSchedule) else list(schedules)
    report = classify_regime([bar.close for bar in bars])
    name = strategy.metadata.name
    if guardian is None or not bool(getattr(guardian, "available", False)):
        return _result(
            strategy=name,
            seed=seed,
            fills=(),
            rejected=(),
            gross=Decimal(0),
            costs=Decimal(0),
            trips=0,
            fail_closed=True,
            assessment=report,
            note="Risk service unavailable. No orders were sent.",
        )

    ledger = Ledger.open(starting_cash)
    fills: list[BacktestFill] = []
    rejected: list[RejectedOrder] = []
    gross = Decimal(0)
    costs = Decimal(0)
    trips = 0
    position = 0
    entry: Decimal | None = None
    open_risk_amount = Decimal(0)
    latched = False
    fail_closed = False
    pending: _Pending | None = None
    symbol = bars[0].symbol.strip().upper()

    for index, bar in enumerate(bars):
        if pending is not None:
            outcome = _fill_or_reject(
                pending,
                bar,
                index,
                ledger,
                guardian,
                schedule_list,
                quantity,
                symbol,
                open_risk_amount,
                latched,
                fills,
                rejected,
            )
            pending = None
            if outcome == "closed":
                fail_closed = True
                break
            if outcome == "buy":
                position = quantity
                entry = bar.open
                open_risk_amount = per_share * Decimal(quantity)
            elif outcome == "sell" and entry is not None and position > 0:
                gross += (bar.open - entry) * Decimal(quantity)
                position = 0
                entry = None
                trips += 1
                open_risk_amount = Decimal(0)
            latched = latched or outcome == "latched"
        if index + 1 >= len(bars):
            continue
        known = bars[: index + 1]
        assessment = classify_regime([item.close for item in known])
        visible = [signal for signal in strategy.generate(known) if signal.bar_index == index]
        signal = _actionable(orders_for_regime(visible, assessment), position)
        if signal is None:
            continue
        side = "BUY" if signal.action == "ENTER_LONG" else "SELL"
        intent = OrderIntent(
            symbol=symbol,
            side=side,
            quantity=quantity if side == "BUY" else position,
            limit_price=bar.close,
            risk_per_share=per_share,
            mode="paper",
            idempotency_key=f"{name}:{seed}:{index}:{signal.action}",
            mark_price=bar.close,
            instrument_tradable=True,
            instrument_type="EQUITY",
        )
        account = _account(ledger, bar, symbol, open_risk_amount, latched)
        decision = gate_order(guardian, intent, account)
        if decision.latch_circuit_breaker:
            latched = True
        if not decision.approved:
            rejected.append(RejectedOrder(index, side, intent.quantity, decision.reasons))
            if _unavailable(decision):
                fail_closed = True
                break
            continue
        pending = _Pending(signal, intent)

    costs = sum((item.costs for item in fills), Decimal(0))
    note = "Risk service unavailable. No further orders were sent." if fail_closed else SYNTHETIC_DISCLAIMER
    return _result(
        strategy=name,
        seed=seed,
        fills=tuple(fills),
        rejected=tuple(rejected),
        gross=gross,
        costs=costs,
        trips=trips,
        fail_closed=fail_closed,
        assessment=report,
        note=note,
    )


def _fill_or_reject(
    pending: _Pending,
    bar: Bar,
    index: int,
    ledger: Ledger,
    guardian,
    schedule_list: list[ChargeSchedule],
    quantity: int,
    symbol: str,
    open_risk_amount: Decimal,
    latched: bool,
    fills: list[BacktestFill],
    rejected: list[RejectedOrder],
) -> str:
    account = _account(ledger, bar, symbol, open_risk_amount, latched)
    decision = gate_order(guardian, pending.intent, account)
    side = pending.intent.side
    if not decision.approved:
        rejected.append(RejectedOrder(index, side, pending.intent.quantity, decision.reasons))
        if _unavailable(decision):
            return "closed"
        if decision.latch_circuit_breaker:
            return "latched"
        return "rejected"
    try:
        schedule = select_schedule(schedule_list, bar.trade_date)
        breakdown = cost_of_fill(schedule, side=side, quantity=pending.intent.quantity, price=bar.open)
    except RatesNotConfigured:
        rejected.append(RejectedOrder(index, side, pending.intent.quantity, ("charge schedule is not configured",)))
        return "rejected"
    if side == "BUY" and ledger.cash < bar.open * Decimal(pending.intent.quantity) + breakdown.total:
        rejected.append(
            RejectedOrder(index, side, pending.intent.quantity, ("fill would use more cash than is available",))
        )
        return "rejected"
    if side == "BUY":
        ledger.buy(symbol, pending.intent.quantity, bar.open, breakdown.total)
    else:
        ledger.sell(symbol, pending.intent.quantity, bar.open, breakdown.total)
    fills.append(BacktestFill(index, side, pending.intent.quantity, bar.open, breakdown.total))
    if ledger.reconcile().status != "ok":
        raise RuntimeError("ledger diverged after a simulated fill")
    return "buy" if side == "BUY" else "sell"


def _actionable(signals: list[Signal], position: int) -> Signal | None:
    for signal in signals:
        if signal.action == "ENTER_LONG" and position == 0:
            return signal
        if signal.action == "EXIT_LONG" and position > 0:
            return signal
    return None


def _account(
    ledger: Ledger,
    bar: Bar,
    symbol: str,
    open_risk_amount: Decimal,
    latched: bool,
) -> AccountState:
    held = ledger.positions.get(symbol)
    market = Decimal(held.quantity) * bar.close if held is not None else Decimal(0)
    equity = ledger.cash + market
    fraction = Decimal(0) if equity <= 0 else open_risk_amount / equity
    as_of = datetime.combine(bar.trade_date, time(15, 30), tzinfo=timezone.utc)
    positions = {}
    if held is not None:
        positions[symbol] = PositionSnap(held.quantity, held.average_cost)
    realized_net = ledger.realized_gross - ledger.fees
    return AccountState(
        equity=equity,
        cash=ledger.cash,
        daily_pnl=realized_net,
        weekly_pnl=realized_net,
        open_planned_risk_fraction=fraction,
        reconciliation_ok=ledger.reconcile().status == "ok",
        kill_switch=False,
        last_bar_at=as_of,
        as_of=as_of,
        positions=positions,
        circuit_breaker_latched=latched,
    )


def _unavailable(decision) -> bool:
    return any("risk service unavailable" in reason for reason in decision.reasons)


def _result(
    *,
    strategy: str,
    seed: int,
    fills: tuple[BacktestFill, ...],
    rejected: tuple[RejectedOrder, ...],
    gross: Decimal,
    costs: Decimal,
    trips: int,
    fail_closed: bool,
    assessment,
    note: str,
) -> BacktestResult:
    net = gross - costs
    if fail_closed:
        disposition = "risk_unavailable"
        promotion = "not_promoted"
    else:
        judgement = judge_after_costs(gross, net, trips)
        disposition = judgement.disposition
        promotion = "rejected" if disposition == "rejected_unprofitable_net" else "not_promoted"
        note = f"{SYNTHETIC_DISCLAIMER} {judgement.note}"
    return BacktestResult(
        strategy=strategy,
        seed=seed,
        synthetic=True,
        label=SIMULATION_LABEL,
        fills=fills,
        rejected_orders=rejected,
        gross_pnl=gross,
        costs=costs,
        net_pnl=net,
        round_trips=trips,
        disposition=disposition,
        profit_claim=False,
        promoted=False,
        promotion=promotion,
        fail_closed=fail_closed,
        regime=assessment.regime,
        regime_confidence=assessment.confidence,
        abstained=assessment.abstain,
        disclaimer=SYNTHETIC_DISCLAIMER,
        note=note,
    )


def _money(value, name: str) -> Decimal:
    from quantnexus.mathlib.money import D, MoneyTypeError

    try:
        return D(value)
    except MoneyTypeError as exc:
        raise ValueError(f"{name} must be an exact decimal") from exc
