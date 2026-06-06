from __future__ import annotations

import math
import os
import time
from datetime import datetime, timedelta, timezone

from providers.base import ProviderUnavailable
from schemas import Candle, Quote


class AkshareProvider:
    name = "akshare"

    def __init__(self, enabled: bool = True) -> None:
        self.enabled = enabled
        self._ak = None
        self._spot_cache = None
        self._spot_cache_at = 0.0
        self.cache_ttl = max(2.0, float(os.getenv("CACHE_TTL_SECONDS", "10") or "10"))

    def _load(self):
        if not self.enabled:
            raise ProviderUnavailable("AkshareProvider disabled")
        if self._ak is None:
            try:
                import akshare as ak
            except Exception as exc:  # pragma: no cover - optional dependency path
                raise ProviderUnavailable(f"akshare unavailable: {exc}") from exc
            self._ak = ak
        return self._ak

    def search(self, query: str) -> list[Quote]:
        spot = self._spot_frame()

        text = query.strip()
        if not text:
            rows = spot.head(8)
        else:
            rows = spot[
                spot["代码"].astype(str).str.contains(text, case=False, na=False)
                | spot["名称"].astype(str).str.contains(text, case=False, na=False)
            ].head(8)
        return [self._quote_from_row(row) for _, row in rows.iterrows()]

    def quote(self, symbol: str) -> Quote:
        try:
            spot = self._spot_frame()
            row = spot[spot["代码"].astype(str) == symbol].iloc[0]
        except Exception as exc:
            raise ProviderUnavailable(f"akshare quote failed: {exc}") from exc
        return self._quote_from_row(row)

    def candles(self, symbol: str, period: str = "1d", limit: int = 300) -> list[Candle]:
        ak = self._load()
        normalized = symbol.strip()
        try:
            end_date = datetime.now().strftime("%Y%m%d")
            start_date = self._start_date_for_period(period)
            frame = ak.stock_zh_a_hist(symbol=normalized, period="daily", start_date=start_date, end_date=end_date, adjust="qfq")
        except Exception as exc:
            raise ProviderUnavailable(f"akshare candles failed: {exc}") from exc

        frame = frame.tail(min(limit, self._limit_for_period(period)))
        candles: list[Candle] = []
        for _, row in frame.iterrows():
            candles.append(
                Candle(
                    time=str(row["日期"]),
                    open=float(row["开盘"]),
                    high=float(row["最高"]),
                    low=float(row["最低"]),
                    close=float(row["收盘"]),
                    volume=float(row["成交量"]),
                )
            )
        return candles

    def _spot_frame(self):
        self._load()
        now = time.monotonic()
        if self._spot_cache is not None and now - self._spot_cache_at <= self.cache_ttl:
            return self._spot_cache
        try:
            self._spot_cache = self._ak.stock_zh_a_spot_em()
            self._spot_cache_at = now
            return self._spot_cache
        except Exception as exc:
            raise ProviderUnavailable(f"akshare spot failed: {exc}") from exc

    def _quote_from_row(self, row) -> Quote:
        price = _safe_float(row.get("最新价", 0))
        change = _safe_float(row.get("涨跌额", 0))
        change_percent = _safe_float(row.get("涨跌幅", 0))
        return Quote(
            symbol=str(row.get("代码", "")),
            name=str(row.get("名称", "")),
            price=round(price, 2),
            change=round(change, 2),
            changePercent=round(change_percent, 2),
            open=_safe_float(row.get("今开", 0)),
            high=_safe_float(row.get("最高", 0)),
            low=_safe_float(row.get("最低", 0)),
            previousClose=round(price - change, 2) if price else None,
            volume=_safe_float(row.get("成交量", 0)),
            amount=_safe_float(row.get("成交额", 0)),
            timestamp=datetime.now(timezone.utc).isoformat(),
            market="CN",
            exchange=_a_share_exchange(str(row.get("代码", ""))),
        )

    def _candles_from_minute_frame(self, frame) -> list[Candle]:
        candles: list[Candle] = []
        for _, row in frame.iterrows():
            time_value = row.get("时间") or row.get("日期")
            candles.append(
                Candle(
                    time=str(time_value),
                    open=_safe_float(row.get("开盘", 0)),
                    high=_safe_float(row.get("最高", 0)),
                    low=_safe_float(row.get("最低", 0)),
                    close=_safe_float(row.get("收盘", 0)),
                    volume=_safe_float(row.get("成交量", 0)),
                )
            )
        return candles

    def _start_date_for_period(self, period: str) -> str:
        days = {
            "1d": 180,
            "5d": 12,
            "1m": 45,
            "6m": 220,
            "1y": 430,
        }.get(period, 45)
        return (datetime.now() - timedelta(days=days)).strftime("%Y%m%d")

    def _limit_for_period(self, period: str) -> int:
        return {
            "1d": 120,
            "5d": 5,
            "1m": 24,
            "6m": 130,
            "1y": 245,
        }.get(period, 120)


def _safe_float(value) -> float:
    try:
        if value is None:
            return 0.0
        number = float(value)
    except (TypeError, ValueError):
        return 0.0
    return 0.0 if math.isnan(number) or math.isinf(number) else number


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
