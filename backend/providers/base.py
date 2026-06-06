from __future__ import annotations

from typing import Protocol

from schemas import Candle, Quote


class ProviderUnavailable(RuntimeError):
    """Raised when a market data provider cannot serve a request."""


class MarketProvider(Protocol):
    name: str

    def search(self, query: str) -> list[Quote]:
        ...

    def quote(self, symbol: str) -> Quote:
        ...

    def candles(self, symbol: str, period: str = "1d", limit: int = 300) -> list[Candle]:
        ...
