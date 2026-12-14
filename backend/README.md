# QUANTNEXUS backend

Python package for the paper-trading foundation. See the repository root `README.md` and `QUICKSTART.md`.

```bash
python -m pytest
QUANTNEXUS_LIVE_TRADING_ENABLED=false python -m uvicorn quantnexus.main:app --host 127.0.0.1 --port 8000
```

Live broker execution is not implemented.
