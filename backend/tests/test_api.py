import json
from datetime import datetime, timezone
from decimal import Decimal

from fastapi.testclient import TestClient

from quantnexus.api.app import create_app
from quantnexus.config import Settings, reset_settings_cache
from quantnexus.data.offline import StoredBar
from quantnexus.orders.paper import LIVE_BROKER_WIRED


def _settings(url: str) -> Settings:
    return Settings(live_trading_enabled=False, mode="paper", database_url=url)


def test_health_regime_risk_and_strategies_do_not_invent_market_levels(tmp_path):
    reset_settings_cache()
    app = create_app(_settings(f"sqlite+pysqlite:///{tmp_path}/api.sqlite"))
    client = TestClient(app)
    health = client.get("/health").json()
    assert health["status"] == "ok"
    assert health["live_trading_enabled"] is False
    assert health["live_broker_wired"] is False
    assert health["effective_mode"] == "paper"
    assert health["database"]["connected"] is True
    assert health["database"]["password"] is None
    regime = client.get("/api/regime").json()
    assert regime == {
        "regime": "unknown",
        "indices": [],
        "levels": None,
        "reason": "No live market data is connected. Index levels are not estimated.",
    }
    risk = client.get("/api/risk/status").json()
    assert risk["available"] is True
    assert risk["limits"]["risk_per_trade"] == "0.0025"
    assert risk["limits"]["daily_loss"] == "0.01"
    assert risk["limits"]["weekly_loss"] == "0.02"
    assert risk["limits"]["max_aggregate_open_planned_risk"] == "0.01"
    assert isinstance(risk["limits"]["risk_per_trade"], str)
    assert risk["reconciliation"] == "unavailable"
    strategies = client.get("/api/strategies").json()["strategies"]
    assert {item["name"] for item in strategies} == {
        "sma_trend_long",
        "rsi_mean_reversion_long",
        "donchian_breakout_long",
    }
    for item in strategies:
        assert item["validation"] == "unvalidated"
    costs = client.get("/api/costs").json()
    assert costs["schedules"] == []
    assert costs["status"] == "unconfigured"
    portfolio = client.get("/api/portfolio").json()
    assert portfolio["status"] == "empty"
    assert portfolio["performance"] is None
    assert portfolio["cash"] is None
    data = client.get("/api/data/status").json()
    assert data["network"] == "disabled"
    assert data["bars_loaded"] == 0
    assert client.get("/api/orders").json()["orders"] == []


def test_synthetic_fixture_load_updates_the_offline_bar_count(tmp_path):
    reset_settings_cache()
    app = create_app(_settings(f"sqlite+pysqlite:///{tmp_path}/fixture.sqlite"))
    client = TestClient(app)
    assert client.get("/api/data/status").json()["bars_loaded"] == 0
    loaded = client.get("/api/data/synthetic").json()
    assert loaded["synthetic"] is True
    assert loaded["bars"]
    status = client.get("/api/data/status").json()
    assert status["bars_loaded"] == len(loaded["bars"])
    assert status["network"] == "disabled"
    again = client.get("/api/data/synthetic").json()
    status_again = client.get("/api/data/status").json()
    assert len(again["bars"]) == len(loaded["bars"])
    assert status_again["bars_loaded"] == len(loaded["bars"])


def test_database_password_is_not_in_the_response(tmp_path):
    app = create_app(
        Settings(
            live_trading_enabled=False,
            database_url="postgresql+psycopg://user:super-secret-db-pass@127.0.0.1:1/quantnexus",
        )
    )
    client = TestClient(app)
    body = json.dumps(client.get("/health").json()) + json.dumps(client.get("/api/settings").json())
    assert "super-secret-db-pass" not in body
    assert client.get("/health").json()["database"]["connected"] is False
    assert client.get("/api/settings").json()["live_broker_wired"] is LIVE_BROKER_WIRED


def test_paper_order_fails_closed_without_data_and_accepts_a_labeled_fresh_bar(tmp_path):
    moment = datetime(2026, 6, 15, 4, 0, tzinfo=timezone.utc)
    app = create_app(_settings(f"sqlite+pysqlite:///{tmp_path}/api.sqlite"), clock=lambda: moment)
    client = TestClient(app)
    client.post("/api/portfolio/initialize", json={"cash": "1000000"})
    client.post(
        "/api/instruments",
        json={
            "symbol": "RELIANCE",
            "exchange": "NSE",
            "instrument_type": "EQUITY",
            "name": "Reliance Industries",
        },
    )
    blocked = client.post(
        "/api/orders/paper",
        json={
            "symbol": "RELIANCE",
            "side": "BUY",
            "quantity": 10,
            "limit_price": "100",
            "risk_per_share": "1",
            "idempotency_key": "missing-data",
        },
    ).json()
    assert blocked["state"] == "REJECTED"
    assert "ACKNOWLEDGED" not in blocked["history"]
    app.state.bars.add(
        StoredBar(
            symbol="RELIANCE",
            exchange="NSE",
            bar_time=moment,
            open=Decimal("100"),
            high=Decimal("101"),
            low=Decimal("99"),
            close=Decimal("100"),
            volume=100000,
            synthetic=True,
            source="synthetic-fixture",
        )
    )
    opened = client.post(
        "/api/orders/paper",
        json={
            "symbol": "RELIANCE",
            "side": "BUY",
            "quantity": 10,
            "limit_price": "100",
            "risk_per_share": "1",
            "idempotency_key": "paper-1",
            "mark_price": "100",
        },
    ).json()
    assert opened["state"] == "ACKNOWLEDGED"
    assert opened["synthetic_data"] is True
    assert opened["mode"] == "paper"
    duplicate = client.post(
        "/api/orders/paper",
        json={
            "symbol": "RELIANCE",
            "side": "BUY",
            "quantity": 10,
            "limit_price": "100",
            "risk_per_share": "1",
            "idempotency_key": "paper-1",
            "mark_price": "100",
        },
    ).json()
    assert duplicate["id"] == opened["id"]
    assert len(client.get("/api/orders").json()["orders"]) == 2
    live = client.post(
        "/api/orders/paper",
        json={
            "symbol": "RELIANCE",
            "side": "BUY",
            "quantity": 10,
            "limit_price": "100",
            "risk_per_share": "1",
            "idempotency_key": "live-1",
            "mode": "live",
        },
    ).json()
    assert live["state"] == "REJECTED"
    assert any("live" in reason for reason in live["rejection_reasons"])
    client.post("/api/risk/kill")
    killed = client.post(
        "/api/orders/paper",
        json={
            "symbol": "RELIANCE",
            "side": "BUY",
            "quantity": 1,
            "limit_price": "100",
            "risk_per_share": "1",
            "idempotency_key": "after-kill",
        },
    ).json()
    assert killed["state"] == "REJECTED"
    assert any("kill switch" in reason for reason in killed["rejection_reasons"])


def test_synthetic_strategy_endpoint_does_not_claim_profit(tmp_path):
    app = create_app(_settings(f"sqlite+pysqlite:///{tmp_path}/api.sqlite"))
    payload = TestClient(app).get("/api/strategies/synthetic-runs").json()
    assert "not evidence of profitability" in payload["disclaimer"].lower() or "SYNTHETIC" in payload["disclaimer"]
    assert payload["runs"]
    for run in payload["runs"]:
        assert run["profit_claim"] is False
        assert run["synthetic"] is True
        assert run["fixture_rates"] is True


def test_fill_requires_declared_fees_and_stays_reconcilable(tmp_path):
    moment = datetime(2026, 6, 15, 4, 0, tzinfo=timezone.utc)
    app = create_app(_settings(f"sqlite+pysqlite:///{tmp_path}/api.sqlite"), clock=lambda: moment)
    client = TestClient(app)
    client.post("/api/portfolio/initialize", json={"cash": "1000000"})
    client.post(
        "/api/instruments",
        json={
            "symbol": "RELIANCE",
            "exchange": "NSE",
            "instrument_type": "EQUITY",
            "name": "Reliance Industries",
        },
    )
    app.state.bars.add(
        StoredBar(
            symbol="RELIANCE",
            exchange="NSE",
            bar_time=moment,
            open=Decimal("100"),
            high=Decimal("101"),
            low=Decimal("99"),
            close=Decimal("100"),
            volume=100000,
            synthetic=True,
            source="synthetic-fixture",
        )
    )
    opened = client.post(
        "/api/orders/paper",
        json={
            "symbol": "RELIANCE",
            "side": "BUY",
            "quantity": 10,
            "limit_price": "100",
            "risk_per_share": "1",
            "idempotency_key": "fill-1",
            "mark_price": "100",
        },
    ).json()
    missing_fees = client.post(f"/api/orders/{opened['id']}/fill", json={"quantity": 10, "price": "100"})
    assert missing_fees.status_code == 422
    filled = client.post(
        f"/api/orders/{opened['id']}/fill",
        json={"quantity": 10, "price": "100", "fees": "2.50"},
    ).json()
    assert filled["state"] == "FILLED"
    portfolio = client.get("/api/portfolio").json()
    assert portfolio["status"] == "ok"
    assert portfolio["performance"] is None
    assert portfolio["cash"] == "998997.50"
    assert portfolio["positions"][0]["average_cost"] == "100"


def test_research_ingest_and_derivative_instrument(tmp_path):
    app = create_app(_settings(f"sqlite+pysqlite:///{tmp_path}/api.sqlite"))
    client = TestClient(app)
    stored = client.post(
        "/api/research/ingest",
        json={
            "filename": "note.md",
            "content": "title: Filter\nsource: Original note\nconcept: Short original hypothesis.\n",
        },
    ).json()
    assert stored["stored"][0]["concept"] == "Short original hypothesis."
    refused = client.post(
        "/api/instruments",
        json={
            "symbol": "NIFTY",
            "exchange": "NSE",
            "instrument_type": "FUTURE",
            "name": "Future",
        },
    )
    assert refused.status_code == 400
