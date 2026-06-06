from __future__ import annotations

import math
import os
import time
from datetime import datetime, timedelta, timezone
from typing import Any
import json
import subprocess
import urllib.parse
import urllib.request

from providers.base import ProviderUnavailable
from schemas import Candle, Quote


class EastmoneyProvider:
    name = "eastmoney"

    def __init__(self, enabled: bool = True) -> None:
        self.enabled = enabled
        self.cache_ttl = max(2.0, float(os.getenv("CACHE_TTL_SECONDS", "10") or "10"))
        self._spot_cache: list[dict[str, Any]] | None = None
        self._spot_cache_at = 0.0

    def search(self, query: str) -> list[Quote]:
        self._ensure_enabled()
        text = query.strip().lower()
        if not text:
            return [self.quote(symbol) for symbol in ["600637", "600519", "000001", "002436", "300750"]]

        if text.isdigit() and len(text) == 6:
            try:
                return [self.quote(text)]
            except ProviderUnavailable:
                pass

        rows = [
            row
            for row in self._spot_rows()
            if text in str(row.get("f12", "")).lower() or text in str(row.get("f14", "")).lower()
        ][:8]
        return [self._quote_from_spot_row(row) for row in rows]

    def quote(self, symbol: str) -> Quote:
        self._ensure_enabled()
        secid = _secid(symbol)
        if not secid:
            raise ProviderUnavailable(f"unsupported symbol: {symbol}")

        payload = self._get_json(
            "https://push2.eastmoney.com/api/qt/stock/get",
            {
                "secid": secid,
                "fields": "f43,f44,f45,f46,f47,f48,f57,f58,f60,f169,f170",
            },
        )
        data = payload.get("data")
        if not isinstance(data, dict):
            raise ProviderUnavailable("eastmoney quote missing data")
        return Quote(
            symbol=str(data.get("f57", symbol)),
            name=str(data.get("f58", symbol)),
            price=_scaled(data.get("f43")),
            change=_scaled(data.get("f169")),
            changePercent=_scaled(data.get("f170")),
            open=_scaled(data.get("f46")),
            high=_scaled(data.get("f44")),
            low=_scaled(data.get("f45")),
            previousClose=_scaled(data.get("f60")),
            volume=_safe_float(data.get("f47")),
            amount=_safe_float(data.get("f48")),
            timestamp=datetime.now(timezone.utc).isoformat(),
            market="CN",
            exchange=_a_share_exchange(str(data.get("f57", symbol))),
        )

    def candles(self, symbol: str, period: str = "1d", limit: int = 300) -> list[Candle]:
        self._ensure_enabled()
        secid = _secid(symbol)
        if not secid:
            raise ProviderUnavailable(f"unsupported symbol: {symbol}")

        if period == "5d":
            return self._minute_candles(secid, ndays=5, limit=min(limit, 1300))
        return self._daily_candles(secid, period, limit)

    def _minute_candles(self, secid: str, ndays: int, limit: int) -> list[Candle]:
        payload = self._get_json(
            "https://push2his.eastmoney.com/api/qt/stock/trends2/get",
            {
                "secid": secid,
                "fields1": "f1,f2,f3,f4,f5,f6,f7,f8,f9,f10,f11",
                "fields2": "f51,f52,f53,f54,f55,f56,f57,f58",
                "ndays": str(ndays),
                "iscr": "0",
                "iscca": "0",
            },
        )
        trends = payload.get("data", {}).get("trends") if isinstance(payload.get("data"), dict) else None
        if not isinstance(trends, list):
            raise ProviderUnavailable("eastmoney trends missing data")
        candles = [self._candle_from_csv_line(line) for line in trends if isinstance(line, str)]
        return candles[-limit:]

    def _daily_candles(self, secid: str, period: str, limit: int) -> list[Candle]:
        end_date = datetime.now().strftime("%Y%m%d")
        start_date = self._start_date_for_period(period)
        payload = self._get_json(
            "https://push2his.eastmoney.com/api/qt/stock/kline/get",
            {
                "secid": secid,
                "fields1": "f1,f2,f3,f4,f5,f6",
                "fields2": "f51,f52,f53,f54,f55,f56,f57",
                "klt": "101",
                "fqt": "1",
                "beg": start_date,
                "end": end_date,
                "lmt": str(min(limit, self._limit_for_period(period))),
            },
        )
        klines = payload.get("data", {}).get("klines") if isinstance(payload.get("data"), dict) else None
        if not isinstance(klines, list):
            raise ProviderUnavailable("eastmoney kline missing data")
        return [self._candle_from_csv_line(line) for line in klines if isinstance(line, str)]

    def _spot_rows(self) -> list[dict[str, Any]]:
        now = time.monotonic()
        if self._spot_cache is not None and now - self._spot_cache_at <= self.cache_ttl:
            return self._spot_cache
        payload = self._get_json(
            "https://push2.eastmoney.com/api/qt/clist/get",
            {
                "pn": "1",
                "pz": "12000",
                "po": "1",
                "np": "1",
                "fltt": "2",
                "invt": "2",
                "fid": "f12",
                "fs": "m:1+t:2,m:0+t:6,m:0+t:80,m:0+t:81,m:1+t:23",
                "fields": "f2,f3,f4,f5,f6,f12,f14,f15,f16,f17,f18",
            },
        )
        rows = payload.get("data", {}).get("diff") if isinstance(payload.get("data"), dict) else None
        if not isinstance(rows, list):
            raise ProviderUnavailable("eastmoney spot missing data")
        self._spot_cache = [row for row in rows if isinstance(row, dict)]
        self._spot_cache_at = now
        return self._spot_cache

    def _quote_from_spot_row(self, row: dict[str, Any]) -> Quote:
        return Quote(
            symbol=str(row.get("f12", "")),
            name=str(row.get("f14", "")),
            price=_safe_float(row.get("f2")),
            change=_safe_float(row.get("f4")),
            changePercent=_safe_float(row.get("f3")),
            open=_safe_float(row.get("f17")),
            high=_safe_float(row.get("f15")),
            low=_safe_float(row.get("f16")),
            previousClose=_safe_float(row.get("f18")),
            volume=_safe_float(row.get("f5")),
            amount=_safe_float(row.get("f6")),
            timestamp=datetime.now(timezone.utc).isoformat(),
            market="CN",
            exchange=_a_share_exchange(str(row.get("f12", ""))),
        )

    def _candle_from_csv_line(self, line: str) -> Candle:
        parts = line.split(",")
        if len(parts) < 6:
            raise ProviderUnavailable("invalid candle row")
        open_price = _safe_float(parts[1])
        close = _safe_float(parts[2])
        high = _safe_float(parts[3])
        low = _safe_float(parts[4])
        if open_price <= 0:
            open_price = close
        if high <= 0:
            high = max(open_price, close)
        if low <= 0:
            low = min(open_price, close)
        return Candle(
            time=parts[0],
            open=open_price,
            close=close,
            high=max(high, open_price, close),
            low=min(low, open_price, close),
            volume=_safe_float(parts[5]),
        )

    def _get_json(self, url: str, params: dict[str, str]) -> dict[str, Any]:
        request_url = f"{url}?{urllib.parse.urlencode(params, safe=',:')}"
        try:
            headers = {
                "Referer": "https://quote.eastmoney.com/",
                "User-Agent": "curl/8.0.0",
            }
            request = urllib.request.Request(request_url, headers=headers)
            opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
            with opener.open(request, timeout=8.0) as response:
                payload = json.loads(response.read().decode("utf-8"))
        except Exception as exc:
            payload = self._curl_json(request_url, exc)
        if not isinstance(payload, dict) or payload.get("rc") not in {0, None}:
            raise ProviderUnavailable(f"eastmoney bad response: {payload.get('rc') if isinstance(payload, dict) else 'unknown'}")
        return payload

    def _curl_json(self, request_url: str, original_error: Exception) -> dict[str, Any]:
        last_error: Exception | None = None
        for attempt in range(3):
            try:
                completed = subprocess.run(
                    [
                        "curl",
                        "-L",
                        "-sS",
                        "--max-time",
                        "8",
                        "--retry",
                        "2",
                        "--retry-delay",
                        "1",
                        "--retry-connrefused",
                        "--noproxy",
                        "*",
                        "-H",
                        "Referer: https://quote.eastmoney.com/",
                        request_url,
                    ],
                    capture_output=True,
                    check=True,
                    text=True,
                    timeout=16,
                )
                return json.loads(completed.stdout)
            except Exception as exc:
                last_error = exc
                time.sleep(0.35 * (attempt + 1))
        raise ProviderUnavailable(f"eastmoney request failed: {original_error}; curl fallback failed: {last_error}") from last_error

    def _ensure_enabled(self) -> None:
        if not self.enabled:
            raise ProviderUnavailable("EastmoneyProvider disabled")

    def _start_date_for_period(self, period: str) -> str:
        days = {
            "1d": 180,
            "1m": 45,
            "6m": 220,
            "1y": 430,
        }.get(period, 45)
        return (datetime.now() - timedelta(days=days)).strftime("%Y%m%d")

    def _limit_for_period(self, period: str) -> int:
        return {
            "1d": 120,
            "1m": 28,
            "6m": 145,
            "1y": 260,
        }.get(period, 120)


def _secid(symbol: str) -> str | None:
    code = symbol.strip().upper()
    if not (code.isdigit() and len(code) == 6):
        return None
    market = "1" if code.startswith(("5", "6", "9")) else "0"
    return f"{market}.{code}"


def _a_share_exchange(symbol: str) -> str:
    code = symbol.strip().upper()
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


def _scaled(value: Any) -> float:
    number = _safe_float(value)
    if abs(number) >= 100:
        return round(number / 100, 2)
    return round(number, 2)


def _safe_float(value: Any) -> float:
    try:
        if value is None or value == "-" or value == "":
            return 0.0
        number = float(value)
    except (TypeError, ValueError):
        return 0.0
    return 0.0 if math.isnan(number) or math.isinf(number) else number
