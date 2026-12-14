"""Market-data provider interface.

Offline mode does not open a network connection. Paid sources are not part of
this interface. A provider that requires a network must say so and is not
constructed by the default app.
"""

from typing import Protocol

from quantnexus.data.offline import StoredBar


class BarProvider(Protocol):
    name: str
    requires_network: bool

    def get_bars(
        self,
        symbol: str,
        start: str | None = None,
        end: str | None = None,
    ) -> list[StoredBar]:
        """Return locally available bars. An empty list means no data, not a price."""
