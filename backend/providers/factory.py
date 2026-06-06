from __future__ import annotations

import json
import os
import time
from collections.abc import Callable
from pathlib import Path
from typing import TypeVar

from providers.akshare_provider import AkshareProvider
from providers.base import MarketProvider, ProviderUnavailable
from providers.eastmoney_provider import EastmoneyProvider
from providers.mock_provider import MockProvider
from providers.tonghuashun_provider import TonghuashunProvider
from providers.tencent_provider import TencentProvider
from providers.yahoo_provider import YahooProvider
from schemas import Candle, Quote
from services.ai_settings import read_env_values
from services.search_index import SearchCandidate, quote_search_score, rank_search_candidates

T = TypeVar("T")


def _env(name: str, default: str | None = None) -> str | None:
    return os.getenv(name) or read_env_values().get(name, default)


def _enabled(name: str, default: bool = False) -> bool:
    value = _env(name)
    if value is None:
        return default
    return value.lower() in {"1", "true", "yes", "on"}


class MarketDataService:
    def __init__(self, providers: list[MarketProvider]) -> None:
        self.providers = providers
        self.last_source = providers[-1].name if providers else "none"
        self.last_error: str | None = None
        self._candle_cache: dict[tuple[str, str], tuple[list[Candle], str]] = {}
        self._quote_cache: dict[str, tuple[Quote, float]] = {}
        self._quote_cache_ttl_seconds = max(5, int(float(_env("MARKET_QUOTE_CACHE_TTL_SECONDS", "45") or "45")))
        self._cache_dir = Path(_env("MARKET_CACHE_DIR") or Path(__file__).resolve().parents[1] / ".market-cache")
        self._cache_ttl_seconds = max(60, int(float(_env("MARKET_CANDLE_CACHE_TTL_SECONDS", "21600") or "21600")))

    def search(self, query: str):
        candidates = rank_search_candidates(query, limit=10)
        local_results = self._quotes_from_candidates(candidates, limit=8)
        if self._should_return_local_search(query, candidates, local_results):
            return local_results

        preferred = self._preferred_search(query)
        if preferred is not None:
            return self._merge_search_results(local_results, preferred, limit=8)

        remote_results = self._search_real_providers(query)
        return self._merge_search_results(local_results, remote_results, limit=8)

    def quote(self, symbol: str):
        return self._fallback(lambda provider: provider.quote(symbol))

    def candles(self, symbol: str, period: str = "1d", limit: int = 300):
        key = self._candle_cache_key(symbol, period)
        errors: list[str] = []
        cached_tuple = self._cached_candle_tuple(key)

        for provider in self.providers:
            try:
                result = provider.candles(symbol, period, limit)
            except ProviderUnavailable as exc:
                errors.append(f"{provider.name}: {exc}")
                continue
            except Exception as exc:
                errors.append(f"{provider.name}: {exc}")
                continue

            result_list = list(result)
            if self._should_reject_candles(symbol, period, result_list, provider.name):
                errors.append(f"{provider.name}: rejected unstable five-day candles")
                continue

            if provider.name != "mock" and cached_tuple is not None:
                cached_candles, cached_source = cached_tuple
                cached_list = list(cached_candles[-limit:])
                if self._should_keep_cached_candles(period, cached_list, cached_source, result_list, provider.name):
                    self.last_source = cached_source
                    self.last_error = "; ".join(errors + [f"using cached candles locked to {cached_source}"])
                    return cached_list

            if provider.name == "mock":
                cached = self._cached_candles(key, limit)
                if cached is not None:
                    _, cached_source = self._candle_cache[key]
                    self.last_source = cached_source
                    self.last_error = "; ".join(errors + ["using cached candles after mock fallback"])
                    return cached
                if self._should_skip_mock_candles(symbol, period):
                    errors.append("mock: skipped unstable five-day fallback")
                    continue

            self.last_source = provider.name
            self.last_error = None if not errors else "; ".join(errors)
            if provider.name != "mock":
                self._candle_cache[key] = (result_list, provider.name)
                self._write_cached_candles(key, result_list, provider.name)
            return result_list

        cached = self._cached_candles(key, limit)
        if cached is not None:
            _, cached_source = self._candle_cache[key]
            self.last_source = cached_source
            self.last_error = "; ".join(errors + ["using cached candles after provider failure"])
            return cached

        self.last_error = "; ".join(errors) or "no provider configured"
        raise ProviderUnavailable("; ".join(errors) or "no provider configured")

    def _fallback(self, call: Callable[[MarketProvider], T]) -> T:
        errors: list[str] = []
        for provider in self.providers:
            try:
                result = call(provider)
            except ProviderUnavailable as exc:
                errors.append(f"{provider.name}: {exc}")
                continue
            except Exception as exc:
                errors.append(f"{provider.name}: {exc}")
                continue
            self.last_source = provider.name
            self.last_error = None if not errors else "; ".join(errors)
            self._tag_result_source(result, provider.name)
            return result
        self.last_error = "; ".join(errors) or "no provider configured"
        raise ProviderUnavailable("; ".join(errors) or "no provider configured")

    def _preferred_search(self, query: str):
        text = query.strip().upper()
        if not (text and (text.isalpha() or (text.isdigit() and len(text) == 5))):
            return None
        yahoo = next((provider for provider in self.providers if provider.name == "yahoo"), None)
        if yahoo is None:
            return None
        try:
            result = yahoo.search(query)
        except Exception:
            return None
        result = self._filter_search_quotes(result, query)
        if not result:
            return None
        self.last_source = yahoo.name
        self.last_error = None
        self._tag_result_source(result, yahoo.name)
        return result

    def _quotes_from_candidates(self, candidates: list[SearchCandidate], limit: int) -> list[Quote]:
        quotes: list[Quote] = []
        seen: set[str] = set()
        for candidate in candidates:
            if candidate.symbol.upper() in seen:
                continue
            quote = self._quote_with_market_hint(candidate.symbol, candidate.market)
            if quote is None:
                continue
            if candidate.name:
                quote.name = candidate.name
            quote.market = quote.market or candidate.market
            quote.exchange = quote.exchange or candidate.exchange
            quotes.append(quote)
            seen.add(candidate.symbol.upper())
            if len(quotes) >= limit:
                break
        return quotes

    def _quote_with_market_hint(self, symbol: str, market: str) -> Quote | None:
        cached = self._cached_quote(symbol)
        if cached is not None:
            return cached

        errors: list[str] = []
        for provider in self._providers_for_market(market, allow_mock=False):
            try:
                quote = provider.quote(symbol)
            except Exception as exc:
                errors.append(f"{provider.name}: {exc}")
                continue
            if not self._is_valid_search_quote(quote, provider.name):
                errors.append(f"{provider.name}: invalid search quote")
                continue
            quote.source = provider.name
            self._quote_cache[symbol.upper().strip()] = (quote, time.time())
            self.last_source = provider.name
            self.last_error = None if not errors else "; ".join(errors)
            return quote
        return None

    def _providers_for_market(self, market: str, allow_mock: bool = True) -> list[MarketProvider]:
        preferred_names = {
            "US": ("yahoo", "mock"),
            "HK": ("yahoo", "mock"),
            "CN": ("tencent", "eastmoney", "akshare", "mock"),
        }.get(market, ())
        preferred = [provider for name in preferred_names for provider in self.providers if provider.name == name]
        rest = [provider for provider in self.providers if provider not in preferred]
        providers = preferred + rest
        if not allow_mock:
            providers = [provider for provider in providers if provider.name != "mock"]
        return providers

    def _search_real_providers(self, query: str) -> list[Quote]:
        errors: list[str] = []
        merged: list[Quote] = []
        for provider in self.providers:
            if provider.name == "mock":
                continue
            try:
                result = provider.search(query)
            except ProviderUnavailable as exc:
                errors.append(f"{provider.name}: {exc}")
                continue
            except Exception as exc:
                errors.append(f"{provider.name}: {exc}")
                continue
            self._tag_result_source(result, provider.name)
            merged = self._merge_search_results(merged, self._filter_search_quotes(result, query), limit=8)
            if len(merged) >= 8:
                break
        if merged:
            self.last_source = merged[0].source
            self.last_error = None if not errors else "; ".join(errors)
            return merged
        self.last_error = None if not errors else "; ".join(errors)
        return []

    def _should_return_local_search(self, query: str, candidates: list[SearchCandidate], results: list[Quote]) -> bool:
        text = query.strip()
        if not text:
            return bool(results)
        if not results or not candidates:
            return False
        if candidates[0].score >= 600:
            return True
        if candidates[0].score >= 900:
            return True
        if any("\u4e00" <= char <= "\u9fff" for char in text) and candidates[0].score >= 700:
            return True
        return len(results) >= 6

    def _cached_quote(self, symbol: str) -> Quote | None:
        cached = self._quote_cache.get(symbol.upper().strip())
        if cached is None:
            return None
        quote, stored_at = cached
        if time.time() - stored_at > self._quote_cache_ttl_seconds:
            return None
        if quote.source == "mock":
            return None
        return quote.model_copy()

    def _merge_search_results(self, local_results: list[Quote], remote_results: list[Quote], limit: int) -> list[Quote]:
        merged: list[Quote] = []
        seen: set[str] = set()
        for quote in self._filter_search_quotes([*local_results, *remote_results]):
            key = quote.symbol.upper()
            if key in seen:
                continue
            merged.append(quote)
            seen.add(key)
            if len(merged) >= limit:
                break
        return merged

    def _filter_search_quotes(self, quotes: list[Quote], query: str | None = None) -> list[Quote]:
        return [quote for quote in quotes if self._is_valid_search_quote(quote, quote.source, query)]

    def _is_valid_search_quote(self, quote: Quote, source: str, query: str | None = None) -> bool:
        if source == "mock" or quote.source == "mock":
            return False
        if not quote.symbol or not quote.name:
            return False
        if quote.market not in {"CN", "HK", "US"}:
            return False
        if not quote.exchange:
            return False
        if not (quote.price and quote.price > 0):
            return False
        if query and quote_search_score(query, quote.symbol, quote.name) < 600:
            return False
        return True

    def status(self) -> dict[str, object]:
        return {
            "active": self.last_source,
            "providers": [provider.name for provider in self.providers],
            "fallback": self.last_source == "mock",
            "lastError": self.last_error,
        }

    def _tag_result_source(self, result: object, source: str) -> None:
        if isinstance(result, Quote):
            result.source = source
            return
        if isinstance(result, list):
            for item in result:
                if isinstance(item, Quote):
                    item.source = source

    def _candle_cache_key(self, symbol: str, period: str) -> tuple[str, str]:
        return (symbol.upper().strip(), period)

    def _cached_candles(self, key: tuple[str, str], limit: int) -> list[Candle] | None:
        cached = self._cached_candle_tuple(key)
        if cached is None:
            return None
        candles, _ = cached
        return list(candles[-limit:])

    def _cached_candle_tuple(self, key: tuple[str, str]) -> tuple[list[Candle], str] | None:
        cached = self._candle_cache.get(key)
        if not cached:
            cached = self._read_cached_candles(key)
            if not cached:
                return None
            self._candle_cache[key] = cached
        return cached

    def _cache_file(self, key: tuple[str, str]) -> Path:
        symbol, period = key
        return self._cache_dir / f"{symbol}_{period}.json"

    def _write_cached_candles(self, key: tuple[str, str], candles: list[Candle], source: str) -> None:
        if not candles:
            return
        try:
            self._cache_dir.mkdir(parents=True, exist_ok=True)
            cache_file = self._cache_file(key)
            payload = {
                "source": source,
                "storedAt": time.time(),
                "candles": [candle.model_dump(mode="json") for candle in candles],
            }
            temp_file = cache_file.with_suffix(".tmp")
            temp_file.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
            temp_file.replace(cache_file)
        except Exception:
            return

    def _read_cached_candles(self, key: tuple[str, str]) -> tuple[list[Candle], str] | None:
        try:
            payload = json.loads(self._cache_file(key).read_text(encoding="utf-8"))
            stored_at = float(payload.get("storedAt", 0))
            if time.time() - stored_at > self._cache_ttl_seconds:
                return None
            source = str(payload.get("source") or "cache")
            if source == "mock":
                return None
            raw_candles = payload.get("candles")
            if not isinstance(raw_candles, list):
                return None
            candles = [Candle(**item) for item in raw_candles if isinstance(item, dict)]
            if not candles:
                return None
            return candles, source
        except Exception:
            return None

    def _should_skip_mock_candles(self, symbol: str, period: str) -> bool:
        normalized = symbol.upper().strip()
        return period == "5d" and normalized.isdigit() and len(normalized) == 6

    def _should_reject_candles(self, symbol: str, period: str, candles: list[Candle], provider_name: str) -> bool:
        if not self._should_skip_mock_candles(symbol, period):
            return False
        if provider_name == "mock":
            return True
        if len(candles) < 200:
            return True

        intraday_count = sum(1 for candle in candles if ":" in candle.time)
        if intraday_count < len(candles) * 0.9:
            return True

        trading_days = {candle.time[:10] for candle in candles if candle.time}
        if len(trading_days) < 2:
            return True

        return any(candle.close <= 0 or candle.high <= 0 or candle.low <= 0 for candle in candles)

    def _should_keep_cached_candles(
        self,
        period: str,
        cached: list[Candle],
        cached_source: str,
        incoming: list[Candle],
        incoming_source: str,
    ) -> bool:
        if not cached or not incoming:
            return False
        if len(incoming) < max(20, int(len(cached) * 0.55)):
            return True
        if self._intraday_shape(cached) != self._intraday_shape(incoming):
            return True
        if self._candles_diverge(period, cached, incoming):
            return True
        if incoming_source != cached_source:
            return self._provider_rank(incoming_source) > self._provider_rank(cached_source)
        return False

    def _candles_diverge(self, period: str, cached: list[Candle], incoming: list[Candle]) -> bool:
        cached_last = self._latest_close(cached)
        incoming_last = self._latest_close(incoming)
        if not cached_last or not incoming_last:
            return False
        threshold = 0.075 if period == "5d" else 0.12
        if abs(incoming_last - cached_last) / max(abs(cached_last), 0.01) > threshold:
            return True
        cached_end = cached[-1].time[:10] if cached[-1].time else ""
        incoming_end = incoming[-1].time[:10] if incoming[-1].time else ""
        return bool(cached_end and incoming_end and incoming_end < cached_end)

    def _latest_close(self, candles: list[Candle]) -> float:
        try:
            value = float(candles[-1].close)
        except Exception:
            return 0.0
        return value if value > 0 else 0.0

    def _intraday_shape(self, candles: list[Candle]) -> str:
        intraday = sum(1 for candle in candles if ":" in candle.time)
        return "intraday" if intraday >= len(candles) * 0.6 else "daily"

    def _provider_rank(self, source: str) -> int:
        order = {provider.name: index for index, provider in enumerate(self.providers)}
        return order.get(source, 999)


def build_market_data_service() -> MarketDataService:
    provider_mode = (_env("MARKET_DATA_PROVIDER", "auto") or "auto").lower()
    providers: list[MarketProvider] = []

    if _enabled("TONGHUASHUN_ENABLE", False):
        providers.append(TonghuashunProvider(enabled=True))

    if provider_mode in {"auto", "tencent", "real"} and _enabled("TENCENT_ENABLE", True):
        providers.append(TencentProvider(enabled=True))

    if provider_mode in {"auto", "eastmoney", "real"} and _enabled("EASTMONEY_ENABLE", True):
        providers.append(EastmoneyProvider(enabled=True))

    if provider_mode in {"auto", "akshare", "real"} and _enabled("AKSHARE_ENABLE", True):
        providers.append(AkshareProvider(enabled=True))

    if provider_mode in {"auto", "yahoo", "real"} and _enabled("YAHOO_ENABLE", True):
        providers.append(YahooProvider(enabled=True))

    providers.append(MockProvider())
    return MarketDataService(providers)
