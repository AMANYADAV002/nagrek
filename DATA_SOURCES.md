# Data sources

No paid market-data API is integrated. The default provider is offline. It reads bars already in the process or a local CSV. A missing file returns no bars and an error string. Closes are not filled in.

CSV columns: `symbol`, `exchange`, `bar_time`, `open`, `high`, `low`, `close`, `volume`. Optional: `synthetic`, `source`.

The operator can download NSE or BSE bhavcopies themselves and point the loader at those files. This repository does not fetch them.

`GET /api/data/synthetic` and the strategy runner use a deterministic series labeled `SYNTHETIC FIXTURE`. It is not a listed instrument and not evidence of profitability. The regime endpoint does not read it. Regime stays `unknown`, with an empty index list and null levels, until a live feed exists.

## Charges

Brokerage, STT, exchange, GST, SEBI, stamp, DP, spread, and slippage are fields on an effective-dated schedule. The engine does not contain statutory rates. Official circulars and the broker's tariff must be entered by the operator, with `effective_from` and a source note. Overlapping or missing dates fail closed.

`backend/quantnexus/costs/fixture_rates.py` holds round numbers for tests. The module says they are not statutory and not a broker tariff. `/api/costs` does not load that file.

A paper fill on the HTTP API requires an explicit `fees` decimal string. Fees do not default to zero.

Tests that need a calendar of charges construct a schedule in the test and label it as a fixture.
