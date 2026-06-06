from __future__ import annotations

import math
import random
from datetime import datetime, timedelta, timezone

from schemas import Candle, Quote


STOCKS = [
    {"symbol": "600637", "name": "东方明珠", "base": 8.84, "bias": -0.18, "market": "CN"},
    {"symbol": "600519", "name": "贵州茅台", "base": 1448.5, "bias": 0.35, "market": "CN"},
    {"symbol": "002436", "name": "兴森科技", "base": 12.42, "bias": 0.82, "market": "CN"},
    {"symbol": "000001", "name": "平安银行", "base": 10.91, "bias": -0.12, "market": "CN"},
    {"symbol": "00700", "name": "腾讯控股", "base": 381.2, "bias": 0.46, "market": "HK"},
    {"symbol": "AAPL", "name": "Apple", "base": 198.1, "bias": 0.28, "market": "US"},
    {"symbol": "NVDA", "name": "NVIDIA", "base": 146.7, "bias": 1.18, "market": "US"},
]


PERIOD_CONFIG = {
    "1d": {"points": 96, "step": timedelta(minutes=5)},
    "5d": {"points": 120, "step": timedelta(hours=1)},
    "1m": {"points": 120, "step": timedelta(hours=6)},
    "6m": {"points": 150, "step": timedelta(days=1)},
    "1y": {"points": 220, "step": timedelta(days=1)},
}


class MockProvider:
    name = "mock"

    def search(self, query: str) -> list[Quote]:
        text = query.strip().lower()
        if not text:
            return [self.quote(item["symbol"]) for item in STOCKS[:6]]
        matches = [
            item
            for item in STOCKS
            if text in item["symbol"].lower() or text in item["name"].lower()
        ]
        return [self.quote(item["symbol"]) for item in matches[:8]]

    def quote(self, symbol: str) -> Quote:
        item = self._get_stock(symbol)
        candles = self.candles(item["symbol"], period="1d", limit=96)
        last = candles[-1]
        previous = candles[-2] if len(candles) > 1 else candles[-1]
        change = last.close - previous.close
        change_percent = (change / previous.close) * 100 if previous.close else 0
        amount = last.volume * last.close
        return Quote(
            symbol=item["symbol"],
            name=item["name"],
            price=round(last.close, 2),
            change=round(change, 2),
            changePercent=round(change_percent, 2),
            open=round(candles[0].open, 2),
            high=round(max(c.high for c in candles), 2),
            low=round(min(c.low for c in candles), 2),
            previousClose=round(previous.close, 2),
            volume=round(sum(c.volume for c in candles), 0),
            amount=round(amount, 0),
            timestamp=datetime.now(timezone.utc).isoformat(),
            market=str(item["market"]),
            exchange=_exchange_for_symbol(str(item["symbol"]), str(item["market"])),
        )

    def candles(self, symbol: str, period: str = "1d", limit: int = 300) -> list[Candle]:
        item = self._get_stock(symbol)
        config = PERIOD_CONFIG.get(period, PERIOD_CONFIG["1d"])
        count = min(limit, config["points"])
        rng = random.Random(f"{item['symbol']}:{period}:vibestock")
        now = datetime.now(timezone.utc).replace(second=0, microsecond=0)
        start = now - config["step"] * (count - 1)
        price = item["base"]
        candles: list[Candle] = []

        for index in range(count):
            drift = item["bias"] * (index / max(count - 1, 1)) / 100
            wave = math.sin(index / 7.5) * 0.006 + math.cos(index / 17) * 0.004
            shock = rng.uniform(-0.012, 0.012)
            open_price = price
            close = max(0.01, open_price * (1 + drift / count + wave + shock))
            high = max(open_price, close) * (1 + rng.uniform(0.001, 0.012))
            low = min(open_price, close) * (1 - rng.uniform(0.001, 0.012))
            volume_base = 850000 if item["market"] != "US" else 1800000
            volume = volume_base * (1 + rng.random() * 2.6) * (1 + abs(shock) * 12)
            time_value = start + config["step"] * index
            candles.append(
                Candle(
                    time=time_value.isoformat(),
                    open=round(open_price, 2),
                    high=round(high, 2),
                    low=round(low, 2),
                    close=round(close, 2),
                    volume=round(volume, 0),
                )
            )
            price = close

        return candles

    def _get_stock(self, symbol: str) -> dict[str, object]:
        normalized = symbol.upper().strip()
        for item in STOCKS:
            if item["symbol"].upper() == normalized:
                return item
        return {"symbol": normalized, "name": normalized, "base": 24.8, "bias": 0.1, "market": "CN"}


def _exchange_for_symbol(symbol: str, market: str) -> str:
    if market == "US":
        return "US"
    if market == "HK":
        return "HKEX"
    if symbol.startswith("688"):
        return "SSE_STAR"
    if symbol.startswith(("600", "601", "603", "605", "900")):
        return "SSE_MAIN"
    if symbol.startswith(("000", "001", "002", "003")):
        return "SZSE_MAIN"
    if symbol.startswith("300"):
        return "SZSE_CHINEXT"
    return "CN_A"
