"""In-process paper broker.

There is no live broker adapter. LIVE_BROKER_WIRED is a code constant, not an
environment flag. Duplicate idempotency keys return the original order and do
not create a second order or a second fill.
"""

from datetime import datetime, timezone
from decimal import Decimal
from threading import Lock
from uuid import uuid4

from quantnexus.mathlib.money import D, MoneyTypeError
from quantnexus.orders.states import Fill, Order, OrderState, OrderTransitionError, transition
from quantnexus.risk.guardian import gate_order
from quantnexus.risk.policy import AccountState, OrderIntent

LIVE_BROKER_WIRED = False


class PaperBroker:
    def __init__(self, guardian, clock=None) -> None:
        self.guardian = guardian
        self.clock = clock or (lambda: datetime.now(timezone.utc))
        self._orders_by_key: dict[str, Order] = {}
        self._orders_by_id: dict[str, Order] = {}
        self._lock = Lock()
        self.circuit_latched = False

    def orders(self) -> list[Order]:
        with self._lock:
            return list(self._orders_by_id.values())

    def submit(
        self,
        intent: OrderIntent,
        account: AccountState,
        *,
        synthetic_data: bool = False,
    ) -> Order:
        with self._lock:
            return self._submit(intent, account, synthetic_data)

    def _submit(self, intent: OrderIntent, account: AccountState, synthetic_data: bool) -> Order:
        key = intent.idempotency_key.strip()
        if key and key in self._orders_by_key:
            return self._orders_by_key[key]
        if self.circuit_latched:
            account.circuit_breaker_latched = True
        order = Order(
            id=uuid4().hex,
            idempotency_key=key,
            state=OrderState.CREATED,
            symbol=intent.symbol.strip().upper(),
            side=intent.side,
            quantity=intent.quantity if isinstance(intent.quantity, int) else 0,
            filled_quantity=0,
            limit_price=_price_or_zero(intent.limit_price),
            risk_per_share=_price_or_zero(intent.risk_per_share),
            mode=intent.mode.lower(),
            history=[OrderState.CREATED.value],
            synthetic_data=synthetic_data,
            created_at=self.clock(),
        )
        if key:
            self._orders_by_key[key] = order
        self._orders_by_id[order.id] = order

        problems = _validation_problems(intent)
        if problems:
            order.rejection_reasons = tuple(problems)
            transition(order, OrderState.REJECTED)
            return order
        transition(order, OrderState.VALIDATED)
        if intent.mode.lower() != "paper":
            order.rejection_reasons = ("live execution is disabled",)
            transition(order, OrderState.REJECTED)
            return order
        decision = gate_order(self.guardian, intent, account)
        if decision.latch_circuit_breaker:
            self.circuit_latched = True
        if not decision.approved:
            order.rejection_reasons = decision.reasons
            transition(order, OrderState.REJECTED)
            return order
        transition(order, OrderState.RISK_APPROVED)
        transition(order, OrderState.SUBMITTED)
        transition(order, OrderState.ACKNOWLEDGED)
        return order

    def fill(self, order_id: str, quantity: int, price: Decimal | str | int, filled_at: datetime) -> Order:
        with self._lock:
            order = self._require(order_id)
            if isinstance(quantity, bool) or not isinstance(quantity, int) or quantity <= 0:
                raise OrderTransitionError("fill quantity must be a positive whole number")
            try:
                fill_price = D(price)
            except MoneyTypeError as exc:
                raise OrderTransitionError("fill price must be an exact decimal") from exc
            if fill_price <= 0:
                raise OrderTransitionError("fill price must be positive")
            remaining = order.remaining
            if quantity > remaining:
                raise OrderTransitionError("fill exceeds remaining quantity")
            transition(
                order,
                OrderState.FILLED if quantity == remaining else OrderState.PARTIALLY_FILLED,
            )
            order.filled_quantity += quantity
            order.fills.append(Fill(quantity=quantity, price=fill_price, filled_at=filled_at))
            return order

    def cancel(self, order_id: str) -> Order:
        with self._lock:
            order = self._require(order_id)
            transition(order, OrderState.CANCELLED)
            return order

    def expire(self, order_id: str) -> Order:
        with self._lock:
            order = self._require(order_id)
            transition(order, OrderState.EXPIRED)
            return order

    def _require(self, order_id: str) -> Order:
        try:
            return self._orders_by_id[order_id]
        except KeyError as exc:
            raise KeyError(order_id) from exc


def _validation_problems(intent: OrderIntent) -> tuple[str, ...]:
    problems: list[str] = []
    if not intent.idempotency_key.strip():
        problems.append("idempotency key is required")
    if not intent.symbol.strip():
        problems.append("symbol is required")
    if intent.side not in {"BUY", "SELL"}:
        problems.append("side is invalid")
    if isinstance(intent.quantity, bool) or not isinstance(intent.quantity, int) or intent.quantity <= 0:
        problems.append("quantity must be a positive whole number")
    try:
        price = D(intent.limit_price)
    except MoneyTypeError:
        problems.append("limit price must be an exact decimal")
    else:
        if price <= 0:
            problems.append("limit price must be positive")
    if intent.instrument_type.upper() in {"FUTURE", "OPTION", "FUT", "OPT"}:
        problems.append("derivatives are out of scope")
    if not intent.instrument_tradable:
        problems.append("instrument is not tradable")
    return tuple(problems)


def _price_or_zero(value) -> Decimal:
    try:
        return D(value)
    except (MoneyTypeError, ValueError):
        return Decimal(0)
