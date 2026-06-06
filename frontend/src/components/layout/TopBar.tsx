import { Moon, Radio, Sun } from "lucide-react";
import type { MarketStatus } from "../../types/stock";
import { StockSearch } from "../stock/StockSearch";
import brandLogo from "../../assets/vibestock-brand.png";

interface TopBarProps {
  theme: "light" | "dark";
  marketStatus: MarketStatus | null;
  activeSource?: string | null;
  onToggleTheme: () => void;
  onSelectSymbol: (symbol: string) => void;
}

export function TopBar({ theme, marketStatus, activeSource, onToggleTheme, onSelectSymbol }: TopBarProps) {
  const ThemeIcon = theme === "dark" ? Sun : Moon;
  const rawSource = normalizeSource(activeSource) ?? marketStatus?.active;
  const source = formatSource(rawSource);
  const fallback = rawSource ? rawSource === "mock" || rawSource === "frontend-mock" : Boolean(marketStatus?.fallback);
  const sourceTitle = marketStatus
    ? `当前行情源：${source}${fallback ? "（已回退）" : ""}${marketStatus.lastError ? `；${marketStatus.lastError}` : ""}`
    : "正在检测行情源";

  return (
    <div className="topbar">
      <div className="brand-mark">
        <span className="brand-icon">
          <img src={brandLogo} alt="" />
        </span>
        <span className="brand-text">VibeStock</span>
      </div>
      <StockSearch onSelectSymbol={onSelectSymbol} />
      <div className="topbar-actions">
        <span className={`market-status ${fallback ? "fallback" : "live"}`} title={sourceTitle}>
          <Radio size={13} />
          <span>{source}</span>
        </span>
        <button className="icon-button" type="button" onClick={onToggleTheme} aria-label="切换主题" title="切换主题">
          <ThemeIcon size={17} />
        </button>
      </div>
    </div>
  );
}

function formatSource(source?: string) {
  if (!source) return "检测中";
  if (source === "tencent") return "Tencent";
  if (source === "akshare") return "Akshare";
  if (source === "eastmoney") return "Eastmoney";
  if (source === "yahoo") return "Yahoo";
  if (source === "tonghuashun") return "同花顺";
  if (source === "mock" || source === "frontend-mock") return "Mock";
  return source;
}

function normalizeSource(source?: string | null) {
  if (!source || source === "unknown") return null;
  return source;
}
