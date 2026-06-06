import { Activity, BarChart3, Gauge, TimerReset } from "lucide-react";
import type { Candle, Period, Quote } from "../../types/stock";
import type { MarketSession } from "../../utils/marketSession";

interface StockInsightBarProps {
  quote: Quote | null;
  candles: Candle[];
  period: Period;
  session: MarketSession;
}

type InsightTone = "up" | "down" | "flat" | "warn";

interface InsightItem {
  label: string;
  value: string;
  detail: string;
  tone: InsightTone;
  icon: typeof Activity;
}

export function StockInsightBar({ quote, candles, period, session }: StockInsightBarProps) {
  const items = buildInsights(quote, candles, period, session);

  return (
    <div className="stock-insight-bar" aria-label="盘面状态">
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <div className={`insight-chip ${item.tone}`} key={item.label}>
            <span className="insight-icon">
              <Icon size={13} />
            </span>
            <span className="insight-copy">
              <small>{item.label}</small>
              <strong>{item.value}</strong>
            </span>
            <span className="insight-detail">{item.detail}</span>
          </div>
        );
      })}
    </div>
  );
}

function buildInsights(quote: Quote | null, candles: Candle[], period: Period, session: MarketSession): InsightItem[] {
  const normalized = candles.filter((item) => isFinitePositive(item.close));
  const last = normalized[normalized.length - 1];
  const close = Number(quote?.price || last?.close || 0);
  const ma5 = average(normalized.slice(-5).map((item) => item.close));
  const ma20 = average(normalized.slice(-20).map((item) => item.close));
  const range = recentRange(normalized, period === "5d" ? 120 : 20);
  const volumeState = volumeInsight(normalized, period);

  return [
    {
      label: "时段",
      value: session.label,
      detail: session.isTrading ? "高频刷新" : "低频刷新",
      tone: session.isTrading ? "up" : "flat",
      icon: TimerReset
    },
    trendInsight(close, ma5, ma20),
    {
      label: "量能",
      value: volumeState.value,
      detail: volumeState.detail,
      tone: volumeState.tone,
      icon: BarChart3
    },
    positionInsight(close, range.low, range.high)
  ];
}

function trendInsight(close: number, ma5: number | null, ma20: number | null): InsightItem {
  if (!isFinitePositive(close) || !ma5 || !ma20) {
    return { label: "趋势", value: "等待数据", detail: "均线不足", tone: "flat", icon: Activity };
  }

  if (close > ma5 && ma5 > ma20) {
    return { label: "趋势", value: "偏强", detail: "价在均线上方", tone: "up", icon: Activity };
  }
  if (close < ma5 && ma5 < ma20) {
    return { label: "趋势", value: "偏弱", detail: "价在均线下方", tone: "down", icon: Activity };
  }
  return { label: "趋势", value: "震荡", detail: "均线纠缠", tone: "flat", icon: Activity };
}

function volumeInsight(candles: Candle[], period: Period): Pick<InsightItem, "value" | "detail" | "tone"> {
  const sampleSize = period === "5d" ? 48 : 20;
  if (candles.length < Math.max(8, Math.floor(sampleSize / 2))) {
    return { value: "等待数据", detail: "样本不足", tone: "flat" };
  }

  const latest = Number(candles[candles.length - 1]?.volume ?? 0);
  const previous = candles.slice(-sampleSize - 1, -1).map((item) => item.volume).filter(isFinitePositive);
  const base = average(previous);
  if (!isFinitePositive(latest) || !base) {
    return { value: "平稳", detail: "成交正常", tone: "flat" };
  }

  const ratio = latest / base;
  if (ratio >= 1.8) return { value: "放量", detail: `${ratio.toFixed(1)}x`, tone: "warn" };
  if (ratio <= 0.55) return { value: "缩量", detail: `${ratio.toFixed(1)}x`, tone: "flat" };
  return { value: "平稳", detail: `${ratio.toFixed(1)}x`, tone: "up" };
}

function positionInsight(close: number, low: number | null, high: number | null): InsightItem {
  if (!isFinitePositive(close) || !low || !high || high <= low) {
    return { label: "位置", value: "等待数据", detail: "区间不足", tone: "flat", icon: Gauge };
  }

  const score = (close - low) / (high - low);
  if (score >= 0.78) {
    return { label: "位置", value: "高位", detail: "接近区间上沿", tone: "warn", icon: Gauge };
  }
  if (score <= 0.22) {
    return { label: "位置", value: "低位", detail: "接近区间下沿", tone: "down", icon: Gauge };
  }
  return { label: "位置", value: "中位", detail: "区间中部", tone: "flat", icon: Gauge };
}

function recentRange(candles: Candle[], length: number) {
  const sample = candles.slice(-length);
  const highs = sample.map((item) => item.high).filter(isFinitePositive);
  const lows = sample.map((item) => item.low).filter(isFinitePositive);
  return {
    high: highs.length ? Math.max(...highs) : null,
    low: lows.length ? Math.min(...lows) : null
  };
}

function average(values: number[]) {
  const clean = values.filter(isFinitePositive);
  if (!clean.length) return null;
  return clean.reduce((sum, value) => sum + value, 0) / clean.length;
}

function isFinitePositive(value: number) {
  return Number.isFinite(value) && value > 0;
}
