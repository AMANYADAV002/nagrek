from pathlib import Path

from quantnexus.config import Settings, reset_settings_cache
from quantnexus.orders.paper import LIVE_BROKER_WIRED


def test_settings_default_live_trading_off(monkeypatch):
    monkeypatch.delenv("QUANTNEXUS_LIVE_TRADING_ENABLED", raising=False)
    reset_settings_cache()
    settings = Settings()
    assert settings.live_trading_enabled is False
    assert settings.effective_mode == "paper"
    assert LIVE_BROKER_WIRED is False


def test_shell_start_script_does_not_enable_live_trading():
    script = Path(__file__).resolve().parents[2] / "scripts" / "start-quantnexus.sh"
    text = script.read_text(encoding="utf-8")
    assert "QUANTNEXUS_LIVE_TRADING_ENABLED=false" in text
    assert "http://127.0.0.1:3010" in text
    for line in text.splitlines():
        code = line.split("#", 1)[0]
        assert "LIVE_TRADING_ENABLED=true" not in code.replace(" ", "")


def test_windows_script_does_not_enable_live_trading():
    script = Path(__file__).resolve().parents[2] / "scripts" / "start-quantnexus.ps1"
    text = script.read_text(encoding="utf-8")
    assert 'QUANTNEXUS_LIVE_TRADING_ENABLED = "false"' in text
    assert "does not enable live trading" in text.lower() or "will not" in text.lower()
    for line in text.splitlines():
        code = line.split("#", 1)[0]
        assert 'LIVE_TRADING_ENABLED = "true"' not in code
        assert "LIVE_TRADING_ENABLED\"] = \"true\"" not in code
        assert "LIVE_TRADING_ENABLED'] = 'true'" not in code
