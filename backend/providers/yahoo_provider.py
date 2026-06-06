from __future__ import annotations

import json
import math
import re
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from typing import Any

from providers.base import ProviderUnavailable
from schemas import Candle, Quote


class YahooProvider:
    name = "yahoo"

    def __init__(self, enabled: bool = True) -> None:
        self.enabled = enabled

    def search(self, query: str) -> list[Quote]:
        self._ensure_enabled()
        text = query.strip()
        if not text:
            return [self.quote(symbol) for symbol in ["AAPL", "NVDA", "00700"]]

        direct = _to_yahoo_symbol(text)
        if direct:
            try:
                return [self.quote(text)]
            except ProviderUnavailable:
                pass

        payload = self._get_json("https://query2.finance.yahoo.com/v1/finance/search", {"q": text, "quotesCount": "8", "newsCount": "0"})
        raw_quotes = payload.get("quotes")
        if not isinstance(raw_quotes, list):
            raise ProviderUnavailable("yahoo search missing quotes")

        quotes: list[Quote] = []
        for item in raw_quotes:
            if not isinstance(item, dict):
                continue
            symbol = str(item.get("symbol") or "")
            if not _is_supported_yahoo_symbol(symbol):
                continue
            try:
                quotes.append(self.quote(_display_symbol(symbol)))
            except ProviderUnavailable:
                continue
            if len(quotes) >= 8:
                break
        if not quotes:
            raise ProviderUnavailable("yahoo search returned no supported quotes")
        return quotes

    def quote(self, symbol: str) -> Quote:
        self._ensure_enabled()
        yahoo_symbol = _to_yahoo_symbol(symbol)
        if not yahoo_symbol:
            raise ProviderUnavailable(f"unsupported symbol: {symbol}")

        result = self._chart_result(yahoo_symbol, "5d", "1d")
        meta = result.get("meta") if isinstance(result.get("meta"), dict) else {}
        timestamps = result.get("timestamp") if isinstance(result.get("timestamp"), list) else []
        quote_rows = result.get("indicators", {}).get("quote") if isinstance(result.get("indicators"), dict) else None
        quote_data = quote_rows[0] if isinstance(quote_rows, list) and quote_rows and isinstance(quote_rows[0], dict) else {}

        closes = _clean_series(quote_data.get("close"))
        opens = _clean_series(quote_data.get("open"))
        highs = _clean_series(quote_data.get("high"))
        lows = _clean_series(quote_data.get("low"))
        volumes = _clean_series(quote_data.get("volume"))

        price = _safe_float(meta.get("regularMarketPrice")) or (closes[-1] if closes else 0.0)
        previous_close = _safe_float(meta.get("chartPreviousClose")) or _safe_float(meta.get("previousClose"))
        if not previous_close and len(closes) >= 2:
            previous_close = closes[-2]
        change = price - previous_close if previous_close else 0.0
        change_percent = (change / previous_close) * 100 if previous_close else 0.0
        timestamp = _timestamp_from_meta(meta, timestamps)

        return Quote(
            symbol=_display_symbol(yahoo_symbol),
            name=str(meta.get("shortName") or meta.get("longName") or _display_symbol(yahoo_symbol)),
            price=round(price, 3 if price < 10 else 2),
            change=round(change, 3 if abs(change) < 10 else 2),
            changePercent=round(change_percent, 2),
            open=opens[-1] if opens else None,
            high=highs[-1] if highs else None,
            low=lows[-1] if lows else None,
            previousClose=round(previous_close, 3 if previous_close < 10 else 2) if previous_close else None,
            volume=volumes[-1] if volumes else None,
            amount=(volumes[-1] * price) if volumes and price else None,
            timestamp=timestamp,
            market="HK" if yahoo_symbol.endswith(".HK") else "US",
            exchange="HKEX" if yahoo_symbol.endswith(".HK") else str(meta.get("exchangeName") or meta.get("fullExchangeName") or "US"),
        )

    def candles(self, symbol: str, period: str = "1d", limit: int = 300) -> list[Candle]:
        self._ensure_enabled()
        yahoo_symbol = _to_yahoo_symbol(symbol)
        if not yahoo_symbol:
            raise ProviderUnavailable(f"unsupported symbol: {symbol}")

        if period == "5d":
            range_value = "5d"
            interval = "5m"
        else:
            range_value = {
                "1d": "6mo",
                "1m": "2mo",
                "6m": "8mo",
                "1y": "18mo",
            }.get(period, "6mo")
            interval = "1d"

        result = self._chart_result(yahoo_symbol, range_value, interval)
        timestamps = result.get("timestamp") if isinstance(result.get("timestamp"), list) else []
        quote_rows = result.get("indicators", {}).get("quote") if isinstance(result.get("indicators"), dict) else None
        quote_data = quote_rows[0] if isinstance(quote_rows, list) and quote_rows and isinstance(quote_rows[0], dict) else {}

        candles: list[Candle] = []
        for index, timestamp in enumerate(timestamps):
            open_price = _safe_index(quote_data.get("open"), index)
            close = _safe_index(quote_data.get("close"), index)
            high = _safe_index(quote_data.get("high"), index)
            low = _safe_index(quote_data.get("low"), index)
            if min(open_price, close, high, low) <= 0:
                continue
            time_text = datetime.fromtimestamp(int(timestamp), timezone.utc).strftime("%Y-%m-%d %H:%M" if interval != "1d" else "%Y-%m-%d")
            candles.append(
                Candle(
                    time=time_text,
                    open=open_price,
                    close=close,
                    high=max(high, open_price, close),
                    low=min(low, open_price, close),
                    volume=_safe_index(quote_data.get("volume"), index),
                )
            )
        if not candles:
            raise ProviderUnavailable("yahoo chart returned no candles")
        return candles[-limit:]

    def _chart_result(self, symbol: str, range_value: str, interval: str) -> dict[str, Any]:
        payload = self._get_json(
            f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(symbol)}",
            {
                "range": range_value,
                "interval": interval,
                "includePrePost": "false",
                "events": "div,splits",
            },
        )
        chart = payload.get("chart") if isinstance(payload.get("chart"), dict) else None
        result = chart.get("result") if isinstance(chart, dict) else None
        if not isinstance(result, list) or not result:
            error = chart.get("error") if isinstance(chart, dict) else None
            raise ProviderUnavailable(f"yahoo chart missing result: {error}")
        return result[0]

    def _get_json(self, url: str, params: dict[str, str]) -> dict[str, Any]:
        request_url = f"{url}?{urllib.parse.urlencode(params)}"
        request = urllib.request.Request(
            request_url,
            headers={
                "User-Agent": "Mozilla/5.0 VibeStock/1.0",
                "Accept": "application/json,text/plain,*/*",
            },
        )
        try:
            with urllib.request.urlopen(request, timeout=8.0) as response:
                payload = json.loads(response.read().decode("utf-8"))
        except Exception as exc:
            raise ProviderUnavailable(f"yahoo request failed: {exc}") from exc
        if not isinstance(payload, dict):
            raise ProviderUnavailable("yahoo response is not json object")
        return payload

    def _ensure_enabled(self) -> None:
        if not self.enabled:
            raise ProviderUnavailable("YahooProvider disabled")


def _to_yahoo_symbol(symbol: str) -> str | None:
    code = symbol.strip().upper()
    if not code:
        return None
    if re.fullmatch(r"\d{5}", code):
        return f"{code[-4:]}.HK"
    if re.fullmatch(r"\d{4}\.HK", code):
        return code
    if re.fullmatch(r"[A-Z][A-Z0-9.-]{0,9}", code):
        return code
    return None


def _is_supported_yahoo_symbol(symbol: str) -> bool:
    code = symbol.upper()
    return bool(re.fullmatch(r"[A-Z][A-Z0-9.-]{0,9}", code) or re.fullmatch(r"\d{4}\.HK", code))


def _display_symbol(yahoo_symbol: str) -> str:
    code = yahoo_symbol.upper()
    if code.endswith(".HK") and re.fullmatch(r"\d{4}\.HK", code):
        return f"0{code[:4]}"
    return code


def _timestamp_from_meta(meta: dict[str, Any], timestamps: list[Any]) -> str:
    timestamp = _safe_float(meta.get("regularMarketTime"))
    if not timestamp and timestamps:
        timestamp = _safe_float(timestamps[-1])
    if timestamp:
        return datetime.fromtimestamp(timestamp, timezone.utc).isoformat()
    return datetime.now(timezone.utc).isoformat()


def _clean_series(value: Any) -> list[float]:
    if not isinstance(value, list):
        return []
    return [_safe_float(item) for item in value if _safe_float(item) > 0]


def _safe_index(values: Any, index: int) -> float:
    if not isinstance(values, list) or index >= len(values):
        return 0.0
    return _safe_float(values[index])


def _safe_float(value: Any) -> float:
    try:
        if value is None or value == "":
            return 0.0
        number = float(value)
    except (TypeError, ValueError):
        return 0.0
    return 0.0 if math.isnan(number) or math.isinf(number) else number
