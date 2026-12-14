"""Cash and average-cost ledger.

Money is Decimal. The ledger records fills it is given. Risk Guardian is the
gate that refuses leverage, shorts, and averaging down before an order exists.

Identity, which reconciliation checks:

    cash + sum(quantity * average_cost) + fees - realized_gross == starting_cash

Average cost is the average trade price and does not absorb fees. Fees reduce
cash and are tracked on their own. A sell realizes (price - average cost) * qty
before fees; fees stay in the fees total. Unrealized market value is not invented.
"""

from dataclasses import dataclass, field
from decimal import Decimal

from quantnexus.mathlib.money import D, MoneyTypeError


@dataclass
class Position:
    symbol: str
    quantity: int
    average_cost: Decimal


@dataclass(frozen=True)
class AppliedFill:
    symbol: str
    side: str
    quantity: int
    price: Decimal
    fees: Decimal


@dataclass
class Reconciliation:
    status: str
    delta: Decimal
    reason: str


@dataclass
class Ledger:
    starting_cash: Decimal
    cash: Decimal
    fees: Decimal = Decimal(0)
    realized_gross: Decimal = Decimal(0)
    positions: dict[str, Position] = field(default_factory=dict)
    fills: list[AppliedFill] = field(default_factory=list)

    @classmethod
    def open(cls, cash: Decimal | str | int) -> "Ledger":
        amount = _money(cash, "cash")
        if amount < 0:
            raise ValueError("starting cash cannot be negative")
        return cls(starting_cash=amount, cash=amount)

    def buy(
        self,
        symbol: str,
        quantity: int,
        price: Decimal | str | int,
        fees: Decimal | str | int = 0,
    ) -> None:
        self._apply("BUY", symbol, quantity, price, fees)

    def sell(
        self,
        symbol: str,
        quantity: int,
        price: Decimal | str | int,
        fees: Decimal | str | int = 0,
    ) -> None:
        self._apply("SELL", symbol, quantity, price, fees)

    def _apply(self, side: str, symbol: str, quantity: int, price, fees) -> None:
        if not symbol.strip():
            raise ValueError("symbol is required")
        if isinstance(quantity, bool) or not isinstance(quantity, int) or quantity <= 0:
            raise ValueError("quantity must be a positive whole number")
        trade_price = _money(price, "price")
        if trade_price <= 0:
            raise ValueError("price must be positive")
        fee = _money(fees, "fees")
        if fee < 0:
            raise ValueError("fees cannot be negative")
        key = symbol.strip().upper()
        notion = trade_price * Decimal(quantity)
        current = self.positions.get(key)
        if side == "BUY":
            if self.cash < notion + fee:
                raise ValueError("cash is not sufficient; leverage is not recorded")
            old_qty = current.quantity if current else 0
            old_avg = current.average_cost if current else Decimal(0)
            new_qty = old_qty + quantity
            average = (old_avg * Decimal(old_qty) + trade_price * Decimal(quantity)) / Decimal(new_qty)
            self.positions[key] = Position(key, new_qty, average)
            self.cash -= notion + fee
        else:
            held = current.quantity if current else 0
            if current is None or quantity > held:
                raise ValueError("cannot sell more than the long position")
            self.realized_gross += (trade_price - current.average_cost) * Decimal(quantity)
            left = held - quantity
            if left == 0:
                del self.positions[key]
            else:
                self.positions[key] = Position(key, left, current.average_cost)
            self.cash += notion - fee
        self.fees += fee
        self.fills.append(AppliedFill(key, side, quantity, trade_price, fee))

    def identity_delta(self) -> Decimal:
        basis = sum(
            (Decimal(position.quantity) * position.average_cost for position in self.positions.values()),
            Decimal(0),
        )
        return self.cash + basis + self.fees - self.realized_gross - self.starting_cash

    def reconcile(self) -> Reconciliation:
        replay = Ledger.open(self.starting_cash)
        try:
            for fill in self.fills:
                replay._apply(fill.side, fill.symbol, fill.quantity, fill.price, fill.fees)
        except (ValueError, MoneyTypeError):
            return Reconciliation("unresolved", self.identity_delta(), "fill replay failed")
        delta = self.identity_delta()
        positions_match = _same_positions(self.positions, replay.positions)
        cash_match = self.cash == replay.cash and self.fees == replay.fees
        realized_match = self.realized_gross == replay.realized_gross
        if delta == 0 and positions_match and cash_match and realized_match:
            return Reconciliation("ok", delta, "ledger matches a replay of its fills")
        return Reconciliation("unresolved", delta, "ledger does not match a replay of its fills")


def apply_fill(ledger: Ledger, fill: AppliedFill) -> None:
    ledger._apply(fill.side, fill.symbol, fill.quantity, fill.price, fill.fees)


def _same_positions(left: dict[str, Position], right: dict[str, Position]) -> bool:
    if set(left) != set(right):
        return False
    for key, position in left.items():
        other = right[key]
        if position.quantity != other.quantity or position.average_cost != other.average_cost:
            return False
    return True


def _money(value, name: str) -> Decimal:
    try:
        return D(value)
    except MoneyTypeError as exc:
        raise ValueError(f"{name} must be an exact decimal") from exc
