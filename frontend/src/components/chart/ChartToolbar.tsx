import { RefreshCw } from "lucide-react";
import type { Period } from "../../types/stock";

const PERIODS: { value: Period; label: string }[] = [
  { value: "1d", label: "日K" },
  { value: "5d", label: "5日" },
  { value: "1m", label: "1月" },
  { value: "6m", label: "6月" },
  { value: "1y", label: "1年" }
];

interface ChartToolbarProps {
  period: Period;
  refreshing: boolean;
  nextRefreshIn: number | null;
  lastUpdatedAt: number | null;
  onPeriodChange: (period: Period) => void;
  onRefresh: () => void;
}

export function ChartToolbar({ period, refreshing, nextRefreshIn, lastUpdatedAt, onPeriodChange, onRefresh }: ChartToolbarProps) {
  const isTimeShare = period === "5d";
  const refreshLabel = refreshing ? "刷新中" : nextRefreshIn !== null ? `${nextRefreshIn}s` : "实时";
  const refreshTitle = lastUpdatedAt
    ? `最近刷新：${new Date(lastUpdatedAt).toLocaleTimeString("zh-CN", { hour12: false })}`
    : "等待首次刷新";

  return (
    <div className="chart-toolbar">
      <div className="toolbar-group">
        <div className="timeframe-label">周期</div>
        <div className="segmented-control">
          {PERIODS.map((item) => (
            <button
              className={item.value === period ? "active" : ""}
              key={item.value}
              type="button"
              onClick={() => onPeriodChange(item.value)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>
      <div className="toolbar-side">
        {isTimeShare ? (
          <div className="legend-line">
            <span className="legend price-line">分时</span>
            <span className="legend volume-bars">成交量</span>
          </div>
        ) : (
          <div className="legend-line">
            <span className="legend ma5">MA5</span>
            <span className="legend ma10">MA10</span>
            <span className="legend ma20">MA20</span>
          </div>
        )}
        <div className={`refresh-meter ${refreshing ? "is-refreshing" : ""}`} title={refreshTitle}>
          <span className="refresh-dot" />
          <span>{refreshLabel}</span>
          <button className="refresh-action" type="button" onClick={onRefresh} aria-label="刷新行情" title="刷新行情">
            <RefreshCw size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}
