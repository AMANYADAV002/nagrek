"""HTTP surface for the paper command center.

Index levels are not estimated. Charge schedules are empty until an operator
loads one. Live orders are rejected.
"""

from datetime import datetime, time, timezone
from decimal import Decimal

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, ConfigDict

from quantnexus import __version__
from quantnexus.auditlog import AuditLog
from quantnexus.config import Settings, public_database_view
from quantnexus.data.offline import OfflineBarStore, StoredBar, parse_ohlcv_csv
from quantnexus.db import probe_database
from quantnexus.instruments import InstrumentMaster, InstrumentRejected
from quantnexus.mathlib.money import D, MoneyTypeError
from quantnexus.orders.paper import LIVE_BROKER_WIRED, PaperBroker
from quantnexus.orders.states import Order, OrderState, OrderTransitionError
from quantnexus.portfolio.accounting import Ledger
from quantnexus.research.ingest import ingest_text
from quantnexus.risk.guardian import RiskGuardian
from quantnexus.risk.policy import AccountState, OrderIntent, PositionSnap, RiskPolicy
from quantnexus.backtest.engine import run_backtest
from quantnexus.strategies.fixtures import SIMULATION_LABEL, SYNTHETIC_DISCLAIMER, synthetic_research_bars
from quantnexus.strategies.registry import default_registry
from quantnexus.strategies.runner import run_strategy
from quantnexus.costs.fixture_rates import fixture_schedule

_OPEN_BUY = {
    OrderState.ACKNOWLEDGED,
    OrderState.PARTIALLY_FILLED,
    OrderState.SUBMITTED,
    OrderState.RISK_APPROVED,
}


class CashBody(BaseModel):
    model_config = ConfigDict(strict=True)
    cash: str


class InstrumentBody(BaseModel):
    model_config = ConfigDict(strict=True)
    symbol: str
    exchange: str
    instrument_type: str
    name: str
    tradable: bool | None = None
    isin: str | None = None


class PaperOrderBody(BaseModel):
    model_config = ConfigDict(strict=True)
    symbol: str
    side: str
    quantity: int
    limit_price: str
    risk_per_share: str
    idempotency_key: str
    exchange: str = "NSE"
    mode: str = "paper"
    mark_price: str | None = None
    marks: dict[str, str] | None = None


class FillBody(BaseModel):
    model_config = ConfigDict(strict=True)
    quantity: int
    price: str
    fees: str


class IngestBody(BaseModel):
    model_config = ConfigDict(strict=True)
    filename: str
    content: str


class ConfirmBody(BaseModel):
    model_config = ConfigDict(strict=True)
    confirm: str


def create_app(settings: Settings | None = None, clock=None) -> FastAPI:
    settings = settings or Settings()
    app = FastAPI(title="QUANTNEXUS", version=__version__)
    origins = [item.strip() for item in settings.cors_origins.split(",") if item.strip()]
    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        allow_methods=["GET", "POST"],
        allow_headers=["content-type"],
    )
    policy = RiskPolicy(
        risk_per_trade=settings.risk_per_trade,
        daily_loss_limit=settings.daily_loss_limit,
        weekly_loss_limit=settings.weekly_loss_limit,
        max_aggregate_open_planned_risk=settings.max_aggregate_open_planned_risk,
        max_data_age_seconds=settings.stale_data_seconds,
    )
    guardian = RiskGuardian(policy)
    if settings.kill_switch:
        guardian.trip_kill_switch()
    app.state.settings = settings
    app.state.clock = clock or (lambda: datetime.now(timezone.utc))
    app.state.guardian = guardian
    app.state.broker = PaperBroker(guardian, clock=app.state.clock)
    app.state.registry = default_registry()
    app.state.instruments = InstrumentMaster()
    app.state.bars = OfflineBarStore()
    app.state.ledger = None
    app.state.audit = AuditLog()
    app.state.concepts = []
    app.state.recent_loss_qty = {}
    app.state.database = probe_database(settings.database_url)

    @app.get("/health")
    def health() -> dict:
        return {
            "status": "ok",
            "service": "quantnexus",
            "version": __version__,
            "live_trading_enabled": settings.live_trading_enabled,
            "live_broker_wired": LIVE_BROKER_WIRED,
            "effective_mode": settings.effective_mode,
            "kill_switch": guardian.kill_switch,
            "database": app.state.database,
        }

    @app.get("/api/regime")
    def regime() -> dict:
        return {
            "regime": "unknown",
            "indices": [],
            "levels": None,
            "reason": "No live market data is connected. Index levels are not estimated.",
        }

    @app.get("/api/risk/status")
    def risk_status() -> dict:
        ledger = app.state.ledger
        if ledger is None:
            reconciliation = "unavailable"
        else:
            reconciliation = ledger.reconcile().status
        return {
            "available": guardian.available,
            "kill_switch": guardian.kill_switch,
            "circuit_breaker_latched": app.state.broker.circuit_latched,
            "reconciliation": reconciliation,
            "live_trading_enabled": settings.live_trading_enabled,
            "live_broker_wired": LIVE_BROKER_WIRED,
            "limits": {
                "risk_per_trade": _money(guardian.policy.risk_per_trade),
                "daily_loss": _money(guardian.policy.daily_loss_limit),
                "weekly_loss": _money(guardian.policy.weekly_loss_limit),
                "max_aggregate_open_planned_risk": _money(
                    guardian.policy.max_aggregate_open_planned_risk
                ),
            },
            "pnl_window": (
                "Cumulative realized result since the ledger was opened. "
                "It is not a broker mark-to-market and it does not roll on a clock yet."
            ),
        }

    @app.post("/api/risk/kill")
    def trip_kill() -> dict:
        guardian.trip_kill_switch()
        app.state.audit.append("kill_switch", "risk", "guardian", {"engaged": True})
        return {"kill_switch": True, "live_broker_wired": False}

    @app.post("/api/risk/kill/reset")
    def reset_kill(body: ConfirmBody) -> dict:
        if body.confirm != "RESET_KILL_SWITCH":
            raise HTTPException(status_code=400, detail="reset was not confirmed")
        guardian.reset_kill_switch()
        app.state.audit.append("kill_switch_reset", "risk", "guardian", {"engaged": False})
        return {"kill_switch": False, "live_trading_enabled": settings.live_trading_enabled}

    @app.get("/api/strategies")
    def strategies() -> dict:
        return {
            "strategies": [
                {
                    "name": item.name,
                    "source": item.source,
                    "hypothesis": item.hypothesis,
                    "rules": item.rules,
                    "status": item.status,
                    "validation": item.validation,
                    "parameters": item.parameters,
                }
                for item in app.state.registry.list()
            ]
        }

    @app.get("/api/strategies/synthetic-runs")
    def synthetic_runs() -> dict:
        bars = synthetic_research_bars()
        schedule = fixture_schedule()
        runs = []
        for meta in app.state.registry.list():
            result = run_strategy(app.state.registry.get(meta.name), bars, schedule)
            runs.append(
                {
                    "strategy": result.strategy,
                    "synthetic": result.synthetic,
                    "disclaimer": SYNTHETIC_DISCLAIMER,
                    "round_trips": result.round_trips,
                    "sample_gross_pnl": _money(result.gross_pnl),
                    "sample_costs": _money(result.costs),
                    "sample_net_pnl": _money(result.net_pnl),
                    "disposition": result.disposition,
                    "profit_claim": result.profit_claim,
                    "fixture_rates": result.fixture_rates,
                    "note": result.note,
                    "signal_count": len(result.signals),
                }
            )
        return {"disclaimer": SYNTHETIC_DISCLAIMER, "runs": runs}

    @app.get("/api/backtests/synthetic")
    def synthetic_backtest(seed: int = 7) -> dict:
        try:
            bars = synthetic_research_bars(seed)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        schedule = fixture_schedule()
        runs = []
        for meta in app.state.registry.list():
            result = run_backtest(
                app.state.registry.get(meta.name),
                bars,
                schedule,
                app.state.guardian,
                seed=seed,
            )
            runs.append(
                {
                    "strategy": result.strategy,
                    "seed": result.seed,
                    "label": result.label,
                    "synthetic": result.synthetic,
                    "fill_count": len(result.fills),
                    "fills": [
                        {
                            "bar_index": fill.bar_index,
                            "side": fill.side,
                            "quantity": fill.quantity,
                            "price": _money(fill.price),
                            "costs": _money(fill.costs),
                        }
                        for fill in result.fills
                    ],
                    "rejected_count": len(result.rejected_orders),
                    "gross_pnl": _money(result.gross_pnl),
                    "costs": _money(result.costs),
                    "net_pnl": _money(result.net_pnl),
                    "round_trips": result.round_trips,
                    "disposition": result.disposition,
                    "profit_claim": result.profit_claim,
                    "promoted": result.promoted,
                    "promotion": result.promotion,
                    "fail_closed": result.fail_closed,
                    "regime": result.regime,
                    "regime_confidence": _money(result.regime_confidence),
                    "abstained": result.abstained,
                    "note": result.note,
                }
            )
        return {
            "label": SIMULATION_LABEL,
            "synthetic": True,
            "seed": seed,
            "disclaimer": SYNTHETIC_DISCLAIMER,
            "live_pnl": None,
            "index_levels": None,
            "profit_claim": False,
            "runs": runs,
        }

    @app.get("/api/orders")
    def list_orders() -> dict:
        return {"orders": [_order_payload(order) for order in app.state.broker.orders()]}

    @app.post("/api/orders/paper")
    def place_paper(body: PaperOrderBody) -> dict:
        instrument = app.state.instruments.get(body.exchange, body.symbol)
        tradable = bool(instrument and instrument.tradable)
        instrument_type = instrument.instrument_type if instrument else "EQUITY"
        if instrument is None:
            tradable = False
        try:
            limit_price = D(body.limit_price)
            risk_per_share = D(body.risk_per_share)
            mark = D(body.mark_price) if body.mark_price is not None else None
            marks = {key.strip().upper(): D(value) for key, value in (body.marks or {}).items()}
        except MoneyTypeError as exc:
            raise HTTPException(status_code=400, detail="monetary fields must be decimal strings") from exc
        if mark is not None:
            marks.setdefault(body.symbol.strip().upper(), mark)
        account = _account_for(app, body.symbol, marks)
        bar = app.state.bars.latest(body.symbol)
        intent = OrderIntent(
            symbol=body.symbol,
            side=body.side,
            quantity=body.quantity,
            limit_price=limit_price,
            risk_per_share=risk_per_share,
            mode=body.mode,
            idempotency_key=body.idempotency_key,
            mark_price=mark,
            instrument_tradable=tradable,
            instrument_type=instrument_type,
        )
        order = app.state.broker.submit(
            intent,
            account,
            synthetic_data=bool(bar and bar.synthetic),
        )
        app.state.audit.append(
            "paper_order",
            "order",
            order.id,
            {"state": order.state.value, "symbol": order.symbol, "mode": order.mode},
        )
        return _order_payload(order)

    @app.post("/api/orders/{order_id}/fill")
    def fill_order(order_id: str, body: FillBody) -> dict:
        try:
            price = D(body.price)
            fee = D(body.fees)
        except MoneyTypeError as exc:
            raise HTTPException(status_code=400, detail="price and fees must be decimal strings") from exc
        if fee < 0:
            raise HTTPException(status_code=400, detail="fees cannot be negative")
        existing = next((item for item in app.state.broker.orders() if item.id == order_id), None)
        if existing is None:
            raise HTTPException(status_code=404, detail="order not found")
        ledger = app.state.ledger
        if ledger is not None:
            notion = price * Decimal(body.quantity)
            if existing.side == "BUY" and ledger.cash < notion + fee:
                raise HTTPException(status_code=409, detail="cash is not sufficient")
            held = ledger.positions.get(existing.symbol)
            if existing.side == "SELL" and (held is None or held.quantity < body.quantity):
                raise HTTPException(status_code=409, detail="sell exceeds the long position")
        try:
            order = app.state.broker.fill(order_id, body.quantity, price, app.state.clock())
        except OrderTransitionError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc
        if ledger is not None and order.mode == "paper":
            if order.side == "BUY":
                ledger.buy(order.symbol, body.quantity, price, fee)
            else:
                before = ledger.realized_gross
                ledger.sell(order.symbol, body.quantity, price, fee)
                if ledger.realized_gross - fee < before:
                    app.state.recent_loss_qty[order.symbol] = body.quantity
                else:
                    app.state.recent_loss_qty.pop(order.symbol, None)
        return _order_payload(order)

    @app.get("/api/portfolio")
    def portfolio() -> dict:
        ledger = app.state.ledger
        if ledger is None:
            return {
                "status": "empty",
                "reason": "No portfolio ledger has been initialized.",
                "cash": None,
                "positions": [],
                "performance": None,
            }
        report = ledger.reconcile()
        return {
            "status": report.status,
            "reason": report.reason,
            "cash": _money(ledger.cash),
            "starting_cash": _money(ledger.starting_cash),
            "positions": [
                {
                    "symbol": position.symbol,
                    "quantity": position.quantity,
                    "average_cost": _money(position.average_cost),
                }
                for position in ledger.positions.values()
            ],
            "performance": None,
            "ledger_note": (
                "No fills. This is an empty ledger, not a performance result."
                if not ledger.fills
                else "Ledger totals are accounting facts. They are not a forecast."
            ),
            "fees": _money(ledger.fees),
            "realized_gross": _money(ledger.realized_gross),
        }

    @app.post("/api/portfolio/initialize")
    def initialize_portfolio(body: CashBody) -> dict:
        if app.state.ledger is not None:
            raise HTTPException(status_code=409, detail="a ledger is already open")
        try:
            app.state.ledger = Ledger.open(body.cash)
        except (ValueError, MoneyTypeError) as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        app.state.audit.append("ledger_open", "portfolio", "primary", {"opened": True})
        return portfolio()

    @app.get("/api/instruments")
    def list_instruments() -> dict:
        return {
            "instruments": [
                {
                    "symbol": item.symbol,
                    "exchange": item.exchange,
                    "instrument_type": item.instrument_type,
                    "name": item.name,
                    "tradable": item.tradable,
                    "currency": item.currency,
                }
                for item in app.state.instruments.list()
            ]
        }

    @app.post("/api/instruments")
    def add_instrument(body: InstrumentBody) -> dict:
        try:
            item = app.state.instruments.register(
                body.symbol,
                body.exchange,
                body.instrument_type,
                body.name,
                tradable=body.tradable,
                isin=body.isin,
            )
        except InstrumentRejected as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        return {
            "symbol": item.symbol,
            "exchange": item.exchange,
            "instrument_type": item.instrument_type,
            "tradable": item.tradable,
        }

    @app.get("/api/audit")
    def audit() -> dict:
        return {"events": app.state.audit.events}

    @app.get("/api/costs")
    def costs() -> dict:
        return {
            "status": "unconfigured",
            "schedules": [],
            "note": (
                "No charge schedule is loaded. Official or broker rates must be supplied "
                "with effective dates. Nothing is assumed, and fixture rates are not loaded here."
            ),
        }

    @app.get("/api/data/status")
    def data_status() -> dict:
        count = _bar_count(app.state.bars)
        return {
            "mode": "offline",
            "network": "disabled",
            "requires_network": app.state.bars.requires_network,
            "bars_loaded": count,
            "note": "No market data loaded." if count == 0 else "Local bars only. No network fetch was made.",
        }

    @app.get("/api/data/synthetic")
    def synthetic_bars() -> dict:
        bars = synthetic_research_bars()
        _store_labeled_fixture(app.state.bars, bars)
        return {
            "synthetic": True,
            "disclaimer": SYNTHETIC_DISCLAIMER,
            "symbol": "SYNTHETIC",
            "bars": [
                {
                    "time": bar.trade_date.isoformat(),
                    "open": _money(bar.open),
                    "high": _money(bar.high),
                    "low": _money(bar.low),
                    "close": _money(bar.close),
                    "volume": bar.volume,
                }
                for bar in bars
            ],
        }

    @app.post("/api/data/csv")
    def load_csv(body: IngestBody) -> dict:
        if not body.filename.lower().endswith(".csv"):
            raise HTTPException(status_code=400, detail="only a local CSV is accepted here")
        parsed, errors = parse_ohlcv_csv(body.content)
        for bar in parsed:
            app.state.bars.add(bar)
        return {"loaded": len(parsed), "errors": errors, "network": "disabled"}

    @app.get("/api/settings")
    def public_settings() -> dict:
        return {
            "live_trading_enabled": settings.live_trading_enabled,
            "live_broker_wired": LIVE_BROKER_WIRED,
            "effective_mode": settings.effective_mode,
            "database": public_database_view(settings.database_url),
        }

    @app.get("/api/research/concepts")
    def concepts() -> dict:
        return {"concepts": [_concept_payload(item) for item in app.state.concepts]}

    @app.post("/api/research/ingest")
    def ingest(body: IngestBody) -> dict:
        result = ingest_text(body.content, body.filename)
        known = {item.content_sha256 for item in app.state.concepts}
        for record in result.stored:
            if record.content_sha256 not in known:
                app.state.concepts.append(record)
                known.add(record.content_sha256)
        return {
            "stored": [_concept_payload(item) for item in result.stored],
            "rejected": result.rejected,
        }

    return app


def _account_for(app: FastAPI, symbol: str, marks: dict[str, Decimal]) -> AccountState:
    now = app.state.clock()
    bar = app.state.bars.latest(symbol)
    last_bar_at = bar.bar_time if bar else None
    if last_bar_at is not None and last_bar_at.tzinfo is None:
        last_bar_at = last_bar_at.replace(tzinfo=timezone.utc)
    ledger: Ledger | None = app.state.ledger
    if ledger is None:
        return AccountState(
            equity=Decimal(0),
            cash=Decimal(0),
            daily_pnl=None,
            weekly_pnl=None,
            open_planned_risk_fraction=Decimal(0),
            reconciliation_ok=False,
            kill_switch=app.state.guardian.kill_switch,
            last_bar_at=last_bar_at,
            as_of=now,
            circuit_breaker_latched=app.state.broker.circuit_latched,
        )
    report = ledger.reconcile()
    missing_mark = False
    market_value = Decimal(0)
    positions: dict[str, PositionSnap] = {}
    for held_symbol, position in ledger.positions.items():
        positions[held_symbol] = PositionSnap(position.quantity, position.average_cost)
        mark = marks.get(held_symbol)
        if mark is None or mark <= 0:
            missing_mark = True
        else:
            market_value += mark * Decimal(position.quantity)
    equity = ledger.cash + market_value
    if missing_mark:
        equity = Decimal(0)
    planned = Decimal(0)
    if equity > 0:
        for order in app.state.broker.orders():
            if order.side == "BUY" and order.state in _OPEN_BUY and order.remaining > 0:
                planned += order.risk_per_share * Decimal(order.remaining)
        open_fraction = planned / equity
    else:
        open_fraction = Decimal(0)
    realized_net = ledger.realized_gross - ledger.fees
    return AccountState(
        equity=equity if not missing_mark else Decimal(0),
        cash=ledger.cash,
        daily_pnl=realized_net,
        weekly_pnl=realized_net,
        open_planned_risk_fraction=open_fraction,
        reconciliation_ok=report.status == "ok" and not missing_mark,
        kill_switch=app.state.guardian.kill_switch,
        last_bar_at=last_bar_at,
        as_of=now,
        positions=positions,
        recent_loss_qty=dict(app.state.recent_loss_qty),
        circuit_breaker_latched=app.state.broker.circuit_latched,
    )


def _order_payload(order: Order) -> dict:
    return {
        "id": order.id,
        "idempotency_key": order.idempotency_key,
        "state": order.state.value,
        "symbol": order.symbol,
        "side": order.side,
        "quantity": order.quantity,
        "filled_quantity": order.filled_quantity,
        "limit_price": _money(order.limit_price),
        "mode": order.mode,
        "rejection_reasons": list(order.rejection_reasons),
        "synthetic_data": order.synthetic_data,
        "history": list(order.history),
    }


def _concept_payload(record) -> dict:
    return {
        "title": record.title,
        "source": record.source,
        "concept": record.concept,
        "tags": list(record.tags),
        "origin_filename": record.origin_filename,
    }


def _money(value: Decimal) -> str:
    return format(value, "f")


def _bar_count(store: OfflineBarStore) -> int:
    return len(store._bars)


def _store_labeled_fixture(store: OfflineBarStore, bars) -> None:
    """Keep the labeled fixture in the offline store. A second load does not duplicate it."""

    held = {
        (item.symbol, item.bar_time.date())
        for item in store._bars
        if item.synthetic and item.source == "labeled-synthetic-fixture"
    }
    for bar in bars:
        symbol = bar.symbol.strip().upper()
        if (symbol, bar.trade_date) in held:
            continue
        store.add(
            StoredBar(
                symbol=symbol,
                exchange="SYNTHETIC",
                bar_time=datetime.combine(bar.trade_date, time.min, tzinfo=timezone.utc),
                open=bar.open,
                high=bar.high,
                low=bar.low,
                close=bar.close,
                volume=bar.volume,
                synthetic=True,
                source="labeled-synthetic-fixture",
            )
        )
        held.add((symbol, bar.trade_date))
