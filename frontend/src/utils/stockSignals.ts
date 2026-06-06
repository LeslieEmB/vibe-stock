import type { Candle, Period, Quote } from "../types/stock";
import type { MarketSession } from "./marketSession";
import { formatPercent, formatPrice } from "./format";

export type SignalTone = "up" | "down" | "flat" | "warn";

export interface WatchSignal {
  label: string;
  detail: string;
  tone: SignalTone;
  score: number;
}

export interface MarketBrief {
  title: string;
  sentence: string;
  tone: SignalTone;
  points: string[];
}

export function buildWatchSignal(quote: Quote): WatchSignal {
  const change = Number(quote.changePercent);
  const position = intradayPosition(quote);
  const previousClose = Number(quote.previousClose);
  const price = Number(quote.price);

  if (Number.isFinite(change) && change >= 9.4 && isAShare(quote.symbol)) {
    return { label: "接近涨停", detail: "强势封板观察", tone: "warn", score: 98 };
  }
  if (Number.isFinite(change) && change <= -9.4 && isAShare(quote.symbol)) {
    return { label: "接近跌停", detail: "风险优先", tone: "down", score: 96 };
  }
  if (Number.isFinite(change) && change >= 3) {
    return { label: "强势", detail: position && position > 0.72 ? "高位运行" : "留意承接", tone: "up", score: 78 };
  }
  if (Number.isFinite(change) && change <= -3) {
    return { label: "偏弱", detail: position && position < 0.35 ? "低位徘徊" : "观察修复", tone: "down", score: 76 };
  }
  if (position !== null && position >= 0.82) {
    return { label: "近高位", detail: "接近日内上沿", tone: "warn", score: 64 };
  }
  if (position !== null && position <= 0.18) {
    return { label: "近低位", detail: "接近日内下沿", tone: "down", score: 62 };
  }
  if (Number.isFinite(price) && Number.isFinite(previousClose) && previousClose > 0 && price >= previousClose) {
    return { label: "水上", detail: "略强于昨收", tone: "up", score: 52 };
  }
  if (Number.isFinite(price) && Number.isFinite(previousClose) && previousClose > 0 && price < previousClose) {
    return { label: "水下", detail: "弱于昨收", tone: "flat", score: 50 };
  }
  return { label: "观察", detail: "等待信号", tone: "flat", score: 40 };
}

export function buildMarketBrief(quote: Quote | null, candles: Candle[], period: Period, session: MarketSession): MarketBrief {
  if (!quote || candles.length < 5) {
    return {
      title: "盘面简报",
      sentence: "当前数据还在同步，等报价和图表稳定后再给出盘面摘要。",
      tone: "flat",
      points: ["等待行情", session.label, "仅作观察"]
    };
  }

  const cleanCandles = candles.filter((item) => isFinitePositive(item.close));
  const price = Number(quote.price);
  const change = Number(quote.changePercent);
  const ma5 = average(cleanCandles.slice(-5).map((item) => item.close));
  const ma20 = average(cleanCandles.slice(-20).map((item) => item.close));
  const rangeLength = period === "5d" ? 120 : 30;
  const range = recentRange(cleanCandles, rangeLength);
  const position = range.high && range.low && range.high > range.low ? (price - range.low) / (range.high - range.low) : null;
  const trend = trendText(price, ma5, ma20);
  const volume = volumeText(cleanCandles, period);
  const tone = toneFrom(change, trend.value, position);

  const support = range.low ? formatPrice(range.low) : "--";
  const resistance = range.high ? formatPrice(range.high) : "--";
  const place = positionText(position);
  const water = Number.isFinite(change) ? `${formatPercent(change)}，${change >= 0 ? "站在昨收上方" : "仍在昨收下方"}` : "涨跌幅待确认";
  const sentence = `${quote.name} 当前${trend.value}，${water}，量能${volume.value}，价格${place}。短线先观察 ${support} 附近承接和 ${resistance} 附近抛压，${session.isTrading ? "盘中信号会继续刷新" : "非连续交易时段以收盘结构为主"}。`;

  return {
    title: "盘面简报",
    sentence,
    tone,
    points: [trend.detail, volume.detail, `支撑 ${support}`, `压力 ${resistance}`]
  };
}

function trendText(price: number, ma5: number | null, ma20: number | null) {
  if (!isFinitePositive(price) || !ma5 || !ma20) return { value: "数据不足", detail: "均线待确认" };
  if (price > ma5 && ma5 > ma20) return { value: "偏强", detail: "价在短中期均线上方" };
  if (price < ma5 && ma5 < ma20) return { value: "偏弱", detail: "价在短中期均线下方" };
  return { value: "震荡", detail: "均线结构未形成单边" };
}

function volumeText(candles: Candle[], period: Period) {
  const sampleSize = period === "5d" ? 48 : 20;
  const latest = Number(candles[candles.length - 1]?.volume ?? 0);
  const base = average(candles.slice(-sampleSize - 1, -1).map((item) => item.volume));
  if (!isFinitePositive(latest) || !base) return { value: "待确认", detail: "量能样本不足" };
  const ratio = latest / base;
  if (ratio >= 1.8) return { value: "明显放大", detail: `量能约 ${ratio.toFixed(1)}x` };
  if (ratio <= 0.55) return { value: "偏低", detail: `量能约 ${ratio.toFixed(1)}x` };
  return { value: "平稳", detail: `量能约 ${ratio.toFixed(1)}x` };
}

function toneFrom(change: number, trend: string, position: number | null): SignalTone {
  if (trend === "偏强" && change > 0) return position && position > 0.82 ? "warn" : "up";
  if (trend === "偏弱" || change <= -3) return "down";
  if (position && position > 0.82) return "warn";
  return "flat";
}

function positionText(position: number | null) {
  if (position === null || !Number.isFinite(position)) return "位置待确认";
  if (position >= 0.78) return "接近近期区间上沿";
  if (position <= 0.22) return "接近近期区间下沿";
  return "位于近期区间中部";
}

function intradayPosition(quote: Quote) {
  const price = Number(quote.price);
  const high = Number(quote.high);
  const low = Number(quote.low);
  if (!isFinitePositive(price) || !isFinitePositive(high) || !isFinitePositive(low) || high <= low) return null;
  return Math.min(1, Math.max(0, (price - low) / (high - low)));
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

function isAShare(symbol: string) {
  return /^\d{6}$/.test(symbol.trim());
}
