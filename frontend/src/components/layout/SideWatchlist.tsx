import type { RefObject } from "react";
import { X } from "lucide-react";
import type { Quote } from "../../types/stock";
import { changeClass, formatMarketLabel, formatPercent, formatPrice } from "../../utils/format";
import { buildWatchSignal } from "../../utils/stockSignals";

interface SideWatchlistProps {
  listRef: RefObject<HTMLDivElement | null>;
  quotes: Quote[];
  selectedSymbol: string;
  onSelectSymbol: (symbol: string, quote?: Quote) => void;
  onRemoveSymbol: (symbol: string) => void;
  onWarmSymbol?: (quote: Quote) => void;
}

export function SideWatchlist({ listRef, quotes, selectedSymbol, onSelectSymbol, onRemoveSymbol, onWarmSymbol }: SideWatchlistProps) {
  return (
    <div className="watchlist-panel" ref={listRef}>
      <div className="watchlist-head">
        <span>自选股</span>
        <span>{quotes.length}</span>
      </div>
      <div className="watchlist-columns">
        <span>名称</span>
        <span>最新价</span>
        <span>涨跌幅</span>
      </div>
      <div className="watchlist-body">
        {quotes.length ? quotes.map((quote) => {
          const signal = buildWatchSignal(quote);
          return (
            <button
              className={`watch-row ${quote.symbol === selectedSymbol ? "active" : ""}`}
              key={quote.symbol}
              type="button"
              title={`${signal.label}：${signal.detail}`}
              onClick={() => onSelectSymbol(quote.symbol, quote)}
              onFocus={() => onWarmSymbol?.(quote)}
              onPointerEnter={() => onWarmSymbol?.(quote)}
            >
              <span className="watch-name">
                <strong>{quote.name}</strong>
                <small>
                  <span>{quote.symbol} · {formatMarketLabel(quote)}</span>
                  <em className={`watch-signal ${signal.tone}`}>{signal.label}</em>
                </small>
              </span>
              <span className="watch-price">{formatPrice(quote.price)}</span>
              <span className={`watch-change ${changeClass(quote.changePercent)}`}>{formatPercent(quote.changePercent)}</span>
              <span
                className="watch-remove"
                role="button"
                tabIndex={0}
                aria-label="删除自选"
                title="删除自选"
                onClick={(event) => {
                  event.stopPropagation();
                  onRemoveSymbol(quote.symbol);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.stopPropagation();
                    onRemoveSymbol(quote.symbol);
                  }
                }}
              >
                <X size={13} />
              </span>
            </button>
          );
        }) : (
          <div className="watch-empty">
            <strong>暂无自选</strong>
            <span>在顶部搜索股票后点亮星标即可加入。</span>
          </div>
        )}
      </div>
    </div>
  );
}
