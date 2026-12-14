"""Database helpers. A failed connection is reported and does not invent data."""

from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine

from quantnexus.config import public_database_view


def make_engine(url: str) -> Engine:
    connect_args: dict = {}
    if url.startswith("sqlite"):
        connect_args["check_same_thread"] = False
    elif url.startswith("postgresql"):
        connect_args["connect_timeout"] = 2
    return create_engine(url, future=True, pool_pre_ping=True, connect_args=connect_args)


def probe_database(url: str) -> dict[str, str | bool | None]:
    view: dict[str, str | bool | None] = dict(public_database_view(url))
    try:
        engine = make_engine(url)
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
        engine.dispose()
    except Exception:
        view["connected"] = False
        view["detail"] = "database unavailable"
        return view
    view["connected"] = True
    return view
