import { Star } from "lucide-react";
import type { Quote } from "../../types/stock";
import { changeClass, formatChange, formatMarketLabel, formatPercent, formatPrice } from "../../utils/format";
import { QuoteStrip } from "./QuoteStrip";

interface StockHeaderProps {
  quote: Quote | null;
  isWatching: boolean;
  onToggleWatch: () => void;
}

export function StockHeader({ quote, isWatching, onToggleWatch }: StockHeaderProps) {
  return (
    <div className="stock-header">
      <div className="stock-title-row">
        <div className="stock-title">
          <span className="stock-name">{quote?.name ?? "--"}</span>
          <span className="stock-symbol">
            <span>{quote?.symbol ?? "--"}</span>
            <span className={`market-pill ${quote?.source === "mock" || quote?.source === "frontend-mock" ? "fallback" : ""}`}>
              {formatMarketLabel(quote)}
            </span>
            <span className={`market-pill source ${quote?.source === "mock" || quote?.source === "frontend-mock" ? "fallback" : ""}`}>
              {formatSource(quote?.source)}
            </span>
            <span className="refresh-stamp">{formatUpdateTime(quote?.timestamp)}</span>
          </span>
        </div>
        <button
          className={`watch-toggle ${isWatching ? "active" : ""}`}
          type="button"
          onClick={onToggleWatch}
          aria-label={isWatching ? "移出自选" : "加入自选"}
          title={isWatching ? "移出自选" : "加入自选"}
          data-star-action
        >
          <Star size={17} fill={isWatching ? "currentColor" : "none"} />
        </button>
      </div>
      <div className="stock-price-row">
        <span className={`stock-price ${changeClass(quote?.changePercent)}`}>{formatPrice(quote?.price)}</span>
        <span className={`stock-delta ${changeClass(quote?.changePercent)}`}>{formatChange(quote?.change)}</span>
        <span className={`stock-delta ${changeClass(quote?.changePercent)}`}>{formatPercent(quote?.changePercent)}</span>
      </div>
      <QuoteStrip quote={quote} />
    </div>
  );
}

function formatSource(source?: string) {
  if (source === "tencent") return "Tencent";
  if (source === "akshare") return "Akshare";
  if (source === "eastmoney") return "Eastmoney";
  if (source === "tonghuashun") return "同花顺";
  if (source === "mock" || source === "frontend-mock") return "Mock";
  return "数据源";
}

function formatUpdateTime(timestamp?: string) {
  if (!timestamp) return "等待刷新";
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "刚刚刷新";
  return `更新 ${date.toLocaleTimeString("zh-CN", { hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" })}`;
}
