# TODO

Not in this pull request:

- A live broker adapter. Do not add one by flipping an environment flag. Paper must never be promoted automatically.
- Official and broker charge schedules supplied by the operator. Fixture rates must stay out of `/api/costs`.
- User-supplied NSE and BSE bhavcopy import from local files, including corporate-action adjustments.
- A cash-session clock and holiday calendar so daily and weekly loss windows roll in Asia/Kolkata. Until then the HTTP path uses cumulative realized results since ledger open.
- Server-side reconstruction of the last losing trade size for the martingale check. The guardian enforces the rule when that state is present. The HTTP fill path records a losing sell quantity; a restart clears the in-memory book.
- Persisting the paper broker and ledger through SQLAlchemy on every request. Models and the migration exist and are tested. The API process keeps the working book in memory.
- PDF ingestion, only if a free parser can be imported without storing long copyrighted text.
- Authentication for a shared deployment. This build is a single-user local console.
- GPU or neural models. The target machine has 4 GB of VRAM. Do not assume a large model fits.

Out of scope until a later explicit decision: derivatives, leverage, and any path that places a live order because a model is confident.
