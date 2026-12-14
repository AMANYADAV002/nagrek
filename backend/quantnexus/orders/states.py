"""Order lifecycle for paper trading.

CREATED → VALIDATED → RISK_APPROVED → SUBMITTED → ACKNOWLEDGED
    → PARTIALLY_FILLED or FILLED
Terminal exits: CANCELLED, REJECTED, EXPIRED.
"""

from dataclasses import dataclass, field
from datetime import datetime
from decimal import Decimal
from enum import Enum


class OrderState(str, Enum):
    CREATED = "CREATED"
    VALIDATED = "VALIDATED"
    RISK_APPROVED = "RISK_APPROVED"
    SUBMITTED = "SUBMITTED"
    ACKNOWLEDGED = "ACKNOWLEDGED"
    PARTIALLY_FILLED = "PARTIALLY_FILLED"
    FILLED = "FILLED"
    CANCELLED = "CANCELLED"
    REJECTED = "REJECTED"
    EXPIRED = "EXPIRED"


TERMINAL = frozenset(
    {
        OrderState.FILLED,
        OrderState.CANCELLED,
        OrderState.REJECTED,
        OrderState.EXPIRED,
    }
)

TRANSITIONS: dict[OrderState, frozenset[OrderState]] = {
    OrderState.CREATED: frozenset({OrderState.VALIDATED, OrderState.REJECTED}),
    OrderState.VALIDATED: frozenset({OrderState.RISK_APPROVED, OrderState.REJECTED}),
    OrderState.RISK_APPROVED: frozenset(
        {OrderState.SUBMITTED, OrderState.CANCELLED, OrderState.REJECTED}
    ),
    OrderState.SUBMITTED: frozenset(
        {OrderState.ACKNOWLEDGED, OrderState.REJECTED, OrderState.EXPIRED}
    ),
    OrderState.ACKNOWLEDGED: frozenset(
        {
            OrderState.PARTIALLY_FILLED,
            OrderState.FILLED,
            OrderState.CANCELLED,
            OrderState.REJECTED,
            OrderState.EXPIRED,
        }
    ),
    OrderState.PARTIALLY_FILLED: frozenset(
        {
            OrderState.PARTIALLY_FILLED,
            OrderState.FILLED,
            OrderState.CANCELLED,
            OrderState.EXPIRED,
        }
    ),
    OrderState.FILLED: frozenset(),
    OrderState.CANCELLED: frozenset(),
    OrderState.REJECTED: frozenset(),
    OrderState.EXPIRED: frozenset(),
}


class OrderTransitionError(Exception):
    """Illegal state change. The order is left as it was."""


@dataclass
class Fill:
    quantity: int
    price: Decimal
    filled_at: datetime


@dataclass
class Order:
    id: str
    idempotency_key: str
    state: OrderState
    symbol: str
    side: str
    quantity: int
    filled_quantity: int
    limit_price: Decimal
    risk_per_share: Decimal
    mode: str
    rejection_reasons: tuple[str, ...] = ()
    fills: list[Fill] = field(default_factory=list)
    history: list[str] = field(default_factory=list)
    synthetic_data: bool = False
    created_at: datetime | None = None

    @property
    def remaining(self) -> int:
        return self.quantity - self.filled_quantity


def transition(order: Order, new_state: OrderState) -> None:
    allowed = TRANSITIONS[order.state]
    if new_state not in allowed:
        raise OrderTransitionError(f"{order.state.value} cannot move to {new_state.value}")
    order.state = new_state
    order.history.append(new_state.value)
