import { useEffect, useRef, useState } from "react";
import type { Candle, Period, Quote } from "../types/stock";
import { fetchCandles, fetchQuote } from "../services/api";
import { getMarketSession, refreshIntervalForSession } from "../utils/marketSession";

const CLOCK_MS = 1000;
const quoteCache = new Map<string, Quote>();
const candleCache = new Map<string, Candle[]>();
const pendingPreloads = new Map<string, Promise<void>>();

function cacheKey(symbol: string, period: Period) {
  return `${symbol}:${period}`;
}

export function preloadStockData(symbol: string, period: Period, quote?: Quote) {
  const key = cacheKey(symbol, period);
  if (quote) quoteCache.set(symbol, quote);
  if (quoteCache.has(symbol) && candleCache.has(key)) return Promise.resolve();
  const pending = pendingPreloads.get(key);
  if (pending) return pending;

  const request = Promise.all([
    quoteCache.has(symbol) ? Promise.resolve(quoteCache.get(symbol) as Quote) : fetchQuote(symbol),
    candleCache.has(key) ? Promise.resolve(candleCache.get(key) as Candle[]) : fetchCandles(symbol, period)
  ])
    .then(([nextQuote, nextCandles]) => {
      quoteCache.set(symbol, nextQuote);
      const currentCandles = candleCache.get(key) ?? [];
      if (!shouldKeepCurrentCandles(period, currentCandles, nextCandles, nextQuote)) {
        candleCache.set(key, nextCandles);
      }
    })
    .catch(() => undefined)
    .finally(() => {
      pendingPreloads.delete(key);
    });

  pendingPreloads.set(key, request);
  return request;
}

export function useStockData(symbol: string, period: Period) {
  const [quote, setQuote] = useState<Quote | null>(null);
  const [candles, setCandles] = useState<Candle[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);
  const [nextRefreshAt, setNextRefreshAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const marketSession = getMarketSession(symbol, now);
  const refreshMs = refreshIntervalForSession(marketSession);
  const quoteRef = useRef<Quote | null>(null);
  const refreshRef = useRef<((showLoading: boolean, force?: boolean) => Promise<void>) | null>(null);

  useEffect(() => {
    quoteRef.current = quote;
  }, [quote]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), CLOCK_MS);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let requestId = 0;
    let activeRequestId = 0;
    const key = cacheKey(symbol, period);
    const cachedQuote = quoteCache.get(symbol);
    const cachedCandles = candleCache.get(key);
    const cachedUpdatedAt = parseTimestamp(cachedQuote?.timestamp);

    setQuote(cachedQuote ?? null);
    quoteRef.current = cachedQuote ?? null;
    setCandles(cachedCandles ?? []);
    setLoading(!(cachedQuote && cachedCandles));
    setRefreshing(false);
    setLastUpdatedAt(cachedUpdatedAt);
    setNextRefreshAt(Date.now() + refreshMs);

    async function load(showLoading: boolean, force = false) {
      if (activeRequestId && !force) return;
      if (document.visibilityState === "hidden" && !showLoading && !force) return;
      const currentRequestId = requestId + 1;
      requestId = currentRequestId;
      activeRequestId = currentRequestId;
      if (showLoading && !(quoteCache.has(symbol) && candleCache.has(key))) setLoading(true);
      if (!showLoading) setRefreshing(true);
      setError(null);
      try {
        const [nextQuote, nextCandles] = await Promise.all([fetchQuote(symbol), fetchCandles(symbol, period)]);
        if (cancelled || currentRequestId !== requestId) return;

        quoteCache.set(symbol, nextQuote);
        quoteRef.current = nextQuote;
        setQuote(nextQuote);
        setCandles((currentCandles) => {
          const referenceQuote = quoteRef.current ?? quoteCache.get(symbol) ?? null;
          if (shouldKeepCurrentCandles(period, currentCandles, nextCandles, referenceQuote)) {
            return currentCandles;
          }
          candleCache.set(key, nextCandles);
          return nextCandles;
        });
        setLastUpdatedAt(Date.now());
      } catch (err) {
        if (cancelled || currentRequestId !== requestId) return;
        setError(err instanceof Error ? err.message : "行情刷新失败");
      } finally {
        if (!cancelled && currentRequestId === requestId) {
          activeRequestId = 0;
          setLoading(false);
          setRefreshing(false);
          setNextRefreshAt(Date.now() + refreshMs);
        }
      }
    }

    refreshRef.current = load;
    void load(true);
    const timer = window.setInterval(() => {
      void load(false);
    }, refreshMs);
    const refreshOnVisible = () => {
      if (document.visibilityState === "visible") {
        void load(false);
      }
    };

    window.addEventListener("focus", refreshOnVisible);
    document.addEventListener("visibilitychange", refreshOnVisible);

    return () => {
      cancelled = true;
      if (refreshRef.current === load) refreshRef.current = null;
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshOnVisible);
      document.removeEventListener("visibilitychange", refreshOnVisible);
    };
  }, [symbol, period, refreshMs]);

  const nextRefreshIn = nextRefreshAt ? Math.max(0, Math.ceil((nextRefreshAt - now) / 1000)) : null;

  function refreshNow() {
    void refreshRef.current?.(false, true);
  }

  return { quote, candles, loading, refreshing, error, lastUpdatedAt, nextRefreshIn, refreshNow, marketSession };
}

function parseTimestamp(timestamp?: string) {
  if (!timestamp) return null;
  const parsed = Date.parse(timestamp);
  return Number.isFinite(parsed) ? parsed : null;
}

function shouldKeepCurrentCandles(period: Period, current: Candle[], next: Candle[], quote: Quote | null) {
  if (current.length < 20 || next.length < 20) return false;
  if (next.length < Math.max(20, Math.floor(current.length * 0.55))) return true;
  if (candleShape(current) !== candleShape(next)) return true;

  const currentClose = latestClose(current);
  const nextClose = latestClose(next);
  const quotePrice = Number(quote?.price);
  if (!Number.isFinite(currentClose) || !Number.isFinite(nextClose) || nextClose <= 0) return false;

  if (Number.isFinite(quotePrice) && quotePrice > 0) {
    const currentDistance = distanceRatio(currentClose, quotePrice);
    const nextDistance = distanceRatio(nextClose, quotePrice);
    const quoteThreshold = period === "5d" ? 0.075 : 0.12;
    if (nextDistance > quoteThreshold && currentDistance <= quoteThreshold) return true;
    if (currentDistance > quoteThreshold && nextDistance <= quoteThreshold) return false;
  }

  const closeThreshold = period === "5d" ? 0.085 : 0.14;
  return distanceRatio(nextClose, currentClose) > closeThreshold || latestDate(next) < latestDate(current);
}

function latestClose(candles: Candle[]) {
  return Number(candles[candles.length - 1]?.close);
}

function distanceRatio(a: number, b: number) {
  return Math.abs(a - b) / Math.max(Math.abs(b), 0.01);
}

function candleShape(candles: Candle[]) {
  const intraday = candles.filter((item) => item.time.includes(":")).length;
  return intraday >= candles.length * 0.6 ? "intraday" : "daily";
}

function latestDate(candles: Candle[]) {
  return candles[candles.length - 1]?.time.slice(0, 10) ?? "";
}
