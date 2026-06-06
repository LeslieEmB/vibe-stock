import { useCallback, useEffect, useMemo, useState } from "react";
import type { Quote } from "../types/stock";
import { fetchQuote } from "../services/api";

const STORAGE_KEY = "vibestock-watchlist";
const DEFAULT_SYMBOLS = ["600637", "600519", "002436", "NVDA"];
const REFRESH_MS = 8000;

function readInitialSymbols() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SYMBOLS;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : DEFAULT_SYMBOLS;
  } catch {
    return DEFAULT_SYMBOLS;
  }
}

export function useWatchlist() {
  const [symbols, setSymbols] = useState<string[]>(readInitialSymbols);
  const [quotes, setQuotes] = useState<Quote[]>([]);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(symbols));
    setQuotes((current) =>
      symbols
        .map((symbol) => current.find((item) => item.symbol === symbol))
        .filter((item): item is Quote => Boolean(item))
    );
    let cancelled = false;

    async function refresh() {
      if (!symbols.length) {
        setQuotes([]);
        return;
      }
      if (document.visibilityState === "hidden") return;
      try {
        const items = await Promise.all(symbols.map((symbol) => fetchQuote(symbol)));
        if (!cancelled) {
          setQuotes((current) =>
            symbols
              .map((symbol) => items.find((item) => item.symbol === symbol) ?? current.find((item) => item.symbol === symbol))
              .filter((item): item is Quote => Boolean(item))
          );
        }
      } catch {
        // Individual quote requests already have fallbacks; keep the last visible list if an unexpected error slips through.
      }
    }

    void refresh();
    const timer = window.setInterval(() => {
      void refresh();
    }, REFRESH_MS);
    const refreshOnVisible = () => {
      if (document.visibilityState === "visible") {
        void refresh();
      }
    };

    window.addEventListener("focus", refreshOnVisible);
    document.addEventListener("visibilitychange", refreshOnVisible);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshOnVisible);
      document.removeEventListener("visibilitychange", refreshOnVisible);
    };
  }, [symbols]);

  const addSymbol = useCallback((symbol: string, quote?: Quote) => {
    setSymbols((current) => (current.includes(symbol) ? current : [symbol, ...current].slice(0, 24)));
    if (quote) {
      setQuotes((current) => {
        const next = current.filter((item) => item.symbol !== symbol);
        return [quote, ...next].slice(0, 24);
      });
    }
  }, []);

  const removeSymbol = useCallback((symbol: string) => {
    setSymbols((current) => current.filter((item) => item !== symbol));
    setQuotes((current) => current.filter((item) => item.symbol !== symbol));
  }, []);

  const hasSymbol = useCallback((symbol: string) => symbols.includes(symbol), [symbols]);

  return useMemo(
    () => ({ symbols, quotes, addSymbol, removeSymbol, hasSymbol }),
    [symbols, quotes, addSymbol, removeSymbol, hasSymbol]
  );
}
