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


class TencentProvider:
    name = "tencent"

    def __init__(self, enabled: bool = True) -> None:
        self.enabled = enabled

    def search(self, query: str) -> list[Quote]:
        self._ensure_enabled()
        text = query.strip()
        if not text:
            return [self.quote(symbol) for symbol in ["600637", "600519", "000001", "002436", "300750"]]
        symbols = self._search_symbols(text)
        quotes: list[Quote] = []
        for symbol in symbols:
            quote = self.quote(symbol)
            if quote.price > 0 and quote.volume and quote.open and quote.high and quote.low:
                quotes.append(quote)
            if len(quotes) >= 8:
                break
        if not quotes:
            raise ProviderUnavailable("tencent search returned no active quotes")
        return quotes

    def quote(self, symbol: str) -> Quote:
        self._ensure_enabled()
        code = _tencent_code(symbol)
        if not code:
            raise ProviderUnavailable(f"unsupported symbol: {symbol}")
        payload = self._daily_payload(code, 2)
        values = self._quote_values(payload, code)
        return Quote(
            symbol=values[2] or symbol,
            name=values[1] or symbol,
            price=_safe_float(values[3]),
            change=_safe_float(values[31]),
            changePercent=_safe_float(values[32]),
            open=_safe_float(values[5]),
            high=_safe_float(values[33]),
            low=_safe_float(values[34]),
            previousClose=_safe_float(values[4]),
            volume=_safe_float(values[36]),
            amount=_safe_float(values[37]) * 10000,
            timestamp=datetime.now(timezone.utc).isoformat(),
            market="CN",
            exchange=_a_share_exchange(values[2] or symbol),
        )

    def candles(self, symbol: str, period: str = "1d", limit: int = 300) -> list[Candle]:
        self._ensure_enabled()
        code = _tencent_code(symbol)
        if not code:
            raise ProviderUnavailable(f"unsupported symbol: {symbol}")
        if period == "5d":
            return self._five_day_minute_candles(code, limit)
        return self._daily_candles(code, period, limit)

    def _daily_candles(self, code: str, period: str, limit: int) -> list[Candle]:
        count = min(limit, self._limit_for_period(period))
        payload = self._daily_payload(code, count)
        data = payload.get("data", {}).get(code) if isinstance(payload.get("data"), dict) else None
        if not isinstance(data, dict):
            raise ProviderUnavailable("tencent daily missing data")
        rows = data.get("qfqday") or data.get("day")
        if not isinstance(rows, list):
            raise ProviderUnavailable("tencent daily rows missing")
        candles = []
        for row in rows:
            if not isinstance(row, list) or len(row) < 6:
                continue
            candles.append(
                Candle(
                    time=str(row[0]),
                    open=_safe_float(row[1]),
                    close=_safe_float(row[2]),
                    high=_safe_float(row[3]),
                    low=_safe_float(row[4]),
                    volume=_safe_float(row[5]),
                )
            )
        return candles[-count:]

    def _minute_candles(self, code: str, limit: int) -> list[Candle]:
        payload = self._get_json(
            "https://proxy.finance.qq.com/ifzqgtimg/appstock/app/minute/query",
            {"code": code},
        )
        data = payload.get("data", {}).get(code, {}).get("data", {}).get("data")
        date = payload.get("data", {}).get(code, {}).get("data", {}).get("date")
        if not isinstance(data, list) or not isinstance(date, str):
            raise ProviderUnavailable("tencent minute missing data")

        candles: list[Candle] = []
        previous_price = 0.0
        previous_volume = 0.0
        for row in data:
            if not isinstance(row, str):
                continue
            parts = row.split()
            if len(parts) < 3:
                continue
            price = _safe_float(parts[1])
            cumulative_volume = _safe_float(parts[2])
            open_price = previous_price or price
            volume = max(0.0, cumulative_volume - previous_volume)
            candles.append(
                Candle(
                    time=f"{date[:4]}-{date[4:6]}-{date[6:]} {parts[0][:2]}:{parts[0][2:]}",
                    open=open_price,
                    high=max(open_price, price),
                    low=min(open_price, price),
                    close=price,
                    volume=volume,
                )
            )
            previous_price = price
            previous_volume = cumulative_volume
        return candles[-limit:]

    def _five_day_minute_candles(self, code: str, limit: int) -> list[Candle]:
        payload = self._get_json(
            "https://proxy.finance.qq.com/ifzqgtimg/appstock/app/kline/mkline",
            {"param": f"{code},m5,,{min(limit, 320)}"},
        )
        data = payload.get("data", {}).get(code) if isinstance(payload.get("data"), dict) else None
        rows = data.get("m5") if isinstance(data, dict) else None
        if not isinstance(rows, list):
            raise ProviderUnavailable("tencent five-day minute rows missing")

        candles: list[Candle] = []
        for row in rows:
            if not isinstance(row, list) or len(row) < 6:
                continue
            time_text = str(row[0])
            if not re.fullmatch(r"\d{12}", time_text):
                continue
            open_price = _safe_float(row[1])
            close = _safe_float(row[2])
            high = _safe_float(row[3])
            low = _safe_float(row[4])
            if min(open_price, close, high, low) <= 0:
                continue
            candles.append(
                Candle(
                    time=f"{time_text[:4]}-{time_text[4:6]}-{time_text[6:8]} {time_text[8:10]}:{time_text[10:12]}",
                    open=open_price,
                    close=close,
                    high=max(high, open_price, close),
                    low=min(low, open_price, close),
                    volume=_safe_float(row[5]),
                )
            )

        latest_days = list(dict.fromkeys(candle.time[:10] for candle in candles))[-5:]
        filtered = [candle for candle in candles if candle.time[:10] in latest_days]
        if len(filtered) < 200:
            raise ProviderUnavailable("tencent five-day minute rows too short")
        return filtered[-limit:]

    def _daily_payload(self, code: str, count: int) -> dict[str, Any]:
        return self._get_json(
            "https://web.ifzq.gtimg.cn/appstock/app/fqkline/get",
            {"param": f"{code},day,,,{count},qfq"},
        )

    def _quote_values(self, payload: dict[str, Any], code: str) -> list[str]:
        data = payload.get("data", {}).get(code) if isinstance(payload.get("data"), dict) else None
        quote = data.get("qt", {}).get(code) if isinstance(data, dict) and isinstance(data.get("qt"), dict) else None
        if not isinstance(quote, list) or len(quote) < 38:
            raise ProviderUnavailable("tencent quote missing data")
        return [str(value) for value in quote]

    def _get_json(self, url: str, params: dict[str, str]) -> dict[str, Any]:
        raw = self._get_text(url, params)
        try:
            return json.loads(raw)
        except Exception as exc:
            raise ProviderUnavailable(f"tencent json parse failed: {exc}") from exc

    def _search_symbols(self, query: str) -> list[str]:
        raw = self._get_text("https://smartbox.gtimg.cn/s3/", {"q": query, "t": "all"})
        match = re.search(r'v_hint="(.*)"', raw)
        if not match:
            raise ProviderUnavailable("tencent search missing data")
        text = match.group(1).encode("utf-8").decode("unicode_escape")
        symbols: list[str] = []
        for item in text.split("^"):
            parts = item.split("~")
            if len(parts) >= 3 and parts[0] in {"sh", "sz"} and parts[1].isdigit():
                symbols.append(parts[1])
        if not symbols:
            raise ProviderUnavailable("tencent search returned no A-share symbols")
        return symbols

    def _get_text(self, url: str, params: dict[str, str]) -> str:
        request_url = f"{url}?{urllib.parse.urlencode(params, safe=',')}"
        request = urllib.request.Request(
            request_url,
            headers={
                "Referer": "https://gu.qq.com/",
                "User-Agent": "curl/8.0.0",
            },
        )
        try:
            with urllib.request.urlopen(request, timeout=8.0) as response:
                return response.read().decode("utf-8")
        except Exception as exc:
            raise ProviderUnavailable(f"tencent request failed: {exc}") from exc

    def _ensure_enabled(self) -> None:
        if not self.enabled:
            raise ProviderUnavailable("TencentProvider disabled")

    def _limit_for_period(self, period: str) -> int:
        return {
            "1d": 120,
            "5d": 5,
            "1m": 28,
            "6m": 145,
            "1y": 260,
        }.get(period, 120)


def _tencent_code(symbol: str) -> str | None:
    code = symbol.strip().lower()
    if re.fullmatch(r"(sh|sz)\d{6}", code):
        return code
    if not (code.isdigit() and len(code) == 6):
        return None
    prefix = "sh" if code.startswith(("5", "6", "9")) else "sz"
    return f"{prefix}{code}"


def _a_share_exchange(symbol: str) -> str:
    code = symbol.strip().lower().replace("sh", "").replace("sz", "")
    if code.startswith("688"):
        return "SSE_STAR"
    if code.startswith(("600", "601", "603", "605", "900")):
        return "SSE_MAIN"
    if code.startswith(("000", "001", "002", "003")):
        return "SZSE_MAIN"
    if code.startswith("300"):
        return "SZSE_CHINEXT"
    if code.startswith(("430", "83", "87", "88")):
        return "BSE"
    if code.startswith(("510", "511", "512", "513", "515", "516", "588")):
        return "SSE_FUND"
    return "CN_A"


def _safe_float(value: Any) -> float:
    try:
        if value is None or value == "-" or value == "":
            return 0.0
        number = float(value)
    except (TypeError, ValueError):
        return 0.0
    return 0.0 if math.isnan(number) or math.isinf(number) else number
