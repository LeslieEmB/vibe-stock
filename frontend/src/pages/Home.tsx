import { useEffect, useRef, useState } from "react";
import { Info } from "lucide-react";
import { AIPanel } from "../components/ai/AIPanel";
import { ChartToolbar } from "../components/chart/ChartToolbar";
import { StockChart } from "../components/chart/StockChart";
import { AppShell } from "../components/layout/AppShell";
import { SideWatchlist } from "../components/layout/SideWatchlist";
import { TopBar } from "../components/layout/TopBar";
import { StockHeader } from "../components/stock/StockHeader";
import { StockBrief } from "../components/stock/StockBrief";
import { StockInsightBar } from "../components/stock/StockInsightBar";
import { useMarketStatus } from "../hooks/useMarketStatus";
import { usePageEnterAnimation } from "../hooks/usePageEnterAnimation";
import { preloadStockData, useStockData } from "../hooks/useStockData";
import { useWatchlist } from "../hooks/useWatchlist";
import { useStockStore } from "../store/stockStore";
import type { Quote } from "../types/stock";
import { captureWatchlistState, playWatchlistFlip, pulseTarget } from "../utils/animations";

export function Home() {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const watchlistRef = useRef<HTMLDivElement | null>(null);
  const warmedKeysRef = useRef<Set<string>>(new Set());
  const [briefOpen, setBriefOpen] = useState(false);
  const { selectedSymbol, period, theme, setSelectedSymbol, setPeriod, toggleTheme } = useStockStore();
  const { quote, candles, loading, refreshing, error, lastUpdatedAt, nextRefreshIn, refreshNow, marketSession } = useStockData(selectedSymbol, period);
  const marketStatus = useMarketStatus(`${selectedSymbol}:${period}:${loading ? "loading" : "ready"}:${lastUpdatedAt ?? 0}`);
  const { symbols: watchlistSymbols, quotes: watchlistQuotes, addSymbol, removeSymbol, hasSymbol } = useWatchlist();
  const isWatching = quote ? hasSymbol(quote.symbol) : false;

  usePageEnterAnimation(rootRef);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    const candidates = watchlistQuotes.filter((item) => item.symbol !== selectedSymbol).slice(0, 5);
    if (!candidates.length) return undefined;

    const timer = window.setTimeout(() => {
      candidates.forEach((item) => {
        const key = `${item.symbol}:${period}`;
        if (warmedKeysRef.current.has(key)) return;
        warmedKeysRef.current.add(key);
        void preloadStockData(item.symbol, period, item);
      });
    }, 420);

    return () => window.clearTimeout(timer);
  }, [watchlistQuotes, period, selectedSymbol]);

  function handleToggleWatch() {
    if (!quote) return;
    const state = captureWatchlistState();
    if (isWatching) {
      removeSymbol(quote.symbol);
    } else {
      addSymbol(quote.symbol, quote);
    }
    window.requestAnimationFrame(() => {
      playWatchlistFlip(state);
      pulseTarget("[data-star-action]");
    });
  }

  function handleRemoveSymbol(symbol: string) {
    const state = captureWatchlistState();
    if (symbol === selectedSymbol) {
      const nextSymbol = watchlistSymbols.find((item) => item !== symbol);
      if (nextSymbol) setSelectedSymbol(nextSymbol);
    }
    removeSymbol(symbol);
    window.requestAnimationFrame(() => playWatchlistFlip(state));
  }

  function handleSelectSymbol(symbol: string, nextQuote?: Quote) {
    if (nextQuote) void preloadStockData(symbol, period, nextQuote);
    setSelectedSymbol(symbol);
  }

  function handleWarmSymbol(nextQuote: Quote) {
    void preloadStockData(nextQuote.symbol, period, nextQuote);
  }

  return (
    <div className="app-root" ref={rootRef} data-theme={theme}>
      <AppShell
        topBar={
          <TopBar
            theme={theme}
            marketStatus={marketStatus}
            activeSource={quote?.source}
            onToggleTheme={toggleTheme}
            onSelectSymbol={setSelectedSymbol}
          />
        }
        watchlist={
          <SideWatchlist
            listRef={watchlistRef}
            quotes={watchlistQuotes}
            selectedSymbol={selectedSymbol}
            onSelectSymbol={handleSelectSymbol}
            onRemoveSymbol={handleRemoveSymbol}
            onWarmSymbol={handleWarmSymbol}
          />
        }
        main={
          <div className="chart-panel">
            <StockHeader quote={quote} isWatching={isWatching} onToggleWatch={handleToggleWatch} />
            <ChartToolbar
              period={period}
              refreshing={refreshing}
              nextRefreshIn={nextRefreshIn}
              lastUpdatedAt={lastUpdatedAt}
              onPeriodChange={setPeriod}
              onRefresh={refreshNow}
            />
            {error ? <div className="inline-error">{error}</div> : null}
            <div className={`chart-stage ${loading ? "is-loading" : ""}`}>
              {briefOpen ? (
                <div className="chart-context-popover">
                  <StockInsightBar quote={quote} candles={candles} period={period} session={marketSession} />
                  <StockBrief quote={quote} candles={candles} period={period} session={marketSession} />
                </div>
              ) : null}
              <StockChart
                candles={candles}
                period={period}
                theme={theme}
                referencePrice={quote?.previousClose}
                readoutAction={
                  <button
                    className={`chart-brief-trigger ${briefOpen ? "active" : ""}`}
                    type="button"
                    onClick={() => setBriefOpen((value) => !value)}
                    aria-expanded={briefOpen}
                    aria-label="查看盘面简报"
                  >
                    <Info size={14} />
                    <span>盘面</span>
                  </button>
                }
              />
              {loading && !candles.length ? (
                <div className="chart-switch-overlay" aria-live="polite">
                  <span className="chart-switch-mark" />
                  <strong>正在切换 {selectedSymbol}</strong>
                  <small>同步行情与图表缓存</small>
                </div>
              ) : null}
            </div>
          </div>
        }
        ai={<AIPanel quote={quote} candles={candles} />}
      />
    </div>
  );
}
