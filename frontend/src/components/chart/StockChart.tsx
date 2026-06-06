import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import {
  type AreaData,
  type BusinessDay,
  ColorType,
  CrosshairMode,
  createChart,
  type CandlestickData,
  type HistogramData,
  LineStyle,
  type LineData,
  type Time,
  type UTCTimestamp
} from "lightweight-charts";
import type { Candle, Period } from "../../types/stock";
import { formatLargeNumber, formatPercent, formatPrice } from "../../utils/format";

interface StockChartProps {
  candles: Candle[];
  period: Period;
  theme: "light" | "dark";
  referencePrice?: number;
  readoutAction?: ReactNode;
}

type HoverData = {
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
} | null;

type NormalizedCandle = Candle & {
  chartTime: Time;
  orderTime: number;
  isIntraday: boolean;
};

type ChartMode = "timeshare" | "candles";

export function StockChart({ candles, period, theme, referencePrice, readoutAction }: StockChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [hover, setHover] = useState<HoverData>(null);

  const normalizedCandles = useMemo(() => normalizeCandles(candles), [candles]);
  const chartMode: ChartMode = period === "5d" ? "timeshare" : "candles";
  const chartData = useMemo(() => normalizedCandles.map(toCandlestick), [normalizedCandles]);
  const timeShareData = useMemo(() => normalizedCandles.map(toTimeShare), [normalizedCandles]);
  const volumeData = useMemo(() => normalizedCandles.map(toVolume), [normalizedCandles]);
  const ma5 = useMemo(() => calculateMA(normalizedCandles, 5), [normalizedCandles]);
  const ma10 = useMemo(() => calculateMA(normalizedCandles, 10), [normalizedCandles]);
  const ma20 = useMemo(() => calculateMA(normalizedCandles, 20), [normalizedCandles]);
  const hasIntradayData = useMemo(() => normalizedCandles.some((candle) => candle.isIntraday), [normalizedCandles]);
  const candleByTime = useMemo(() => new Map(normalizedCandles.map((candle) => [candle.orderTime, candle])), [normalizedCandles]);
  const latestCandle = normalizedCandles.length ? normalizedCandles[normalizedCandles.length - 1] : null;
  const latestMa5 = latestLineValue(ma5);
  const latestMa10 = latestLineValue(ma10);
  const latestMa20 = latestLineValue(ma20);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !normalizedCandles.length) return;

    const isDark = theme === "dark";
    setHover(null);
    const chart = createChart(container, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: isDark ? "#0f131a" : "#fbfcfe" },
        textColor: isDark ? "#8e99aa" : "#667083",
        fontFamily: "'Avenir Next', 'PingFang SC', 'Hiragino Sans GB', sans-serif",
        attributionLogo: false
      },
      rightPriceScale: {
        borderVisible: false,
        scaleMargins: chartMode === "timeshare" ? { top: 0.1, bottom: 0.26 } : { top: 0.08, bottom: 0.28 }
      },
      timeScale: {
        borderVisible: false,
        timeVisible: hasIntradayData,
        secondsVisible: false,
        rightOffset: 6,
        fixLeftEdge: true,
        lockVisibleTimeRangeOnResize: true
      },
      grid: {
        vertLines: { color: isDark ? "rgba(221,230,242,0.045)" : "rgba(27,40,61,0.045)" },
        horzLines: { color: isDark ? "rgba(221,230,242,0.055)" : "rgba(27,40,61,0.055)" }
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: isDark ? "rgba(142,153,170,0.42)" : "rgba(87,101,122,0.38)" },
        horzLine: { color: isDark ? "rgba(142,153,170,0.34)" : "rgba(87,101,122,0.32)" }
      },
      localization: {
        priceFormatter: (price: number) => formatPrice(price)
      }
    });

    const volumeSeries = chart.addHistogramSeries({
      priceFormat: { type: "volume" },
      priceScaleId: "volume",
      base: 0
    });
    volumeSeries.priceScale().applyOptions({
      scaleMargins: { top: 0.78, bottom: 0 }
    });
    volumeSeries.setData(volumeData);

    if (chartMode === "timeshare") {
      const priceSeries = chart.addAreaSeries({
        lineColor: "#2f80ed",
        topColor: isDark ? "rgba(47,128,237,0.34)" : "rgba(47,128,237,0.28)",
        bottomColor: isDark ? "rgba(47,128,237,0.02)" : "rgba(47,128,237,0.015)",
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: true
      });
      priceSeries.setData(timeShareData);
      if (referencePrice && Number.isFinite(referencePrice) && referencePrice > 0) {
        priceSeries.createPriceLine({
          price: referencePrice,
          color: isDark ? "rgba(142,153,170,0.62)" : "rgba(87,101,122,0.5)",
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          axisLabelColor: isDark ? "#2a3342" : "#eef2f7",
          axisLabelTextColor: isDark ? "#c8d2e2" : "#4f5b6d",
          title: "昨收"
        });
      }

      chart.subscribeCrosshairMove((param) => {
        const orderTime = timeToOrderTime(param.time as Time | undefined);
        const candle = orderTime === null ? null : candleByTime.get(orderTime);
        if (!candle) {
          setHover(null);
          return;
        }
        setHover({
          open: candle.open,
          high: candle.high,
          low: candle.low,
          close: candle.close,
          volume: candle.volume
        });
      });
    } else {
      const candleSeries = chart.addCandlestickSeries({
        upColor: "#e05252",
        downColor: "#16a36b",
        borderUpColor: "#e05252",
        borderDownColor: "#16a36b",
        wickUpColor: "#e05252",
        wickDownColor: "#16a36b",
        priceLineVisible: false
      });
      candleSeries.setData(chartData);
      if (latestCandle) {
        const priceLineColor = latestCandle.close >= latestCandle.open ? "#e05252" : "#16a36b";
        candleSeries.createPriceLine({
          price: latestCandle.close,
          color: priceLineColor,
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          axisLabelColor: priceLineColor,
          axisLabelTextColor: "#ffffff",
          title: formatPrice(latestCandle.close)
        });
      }

      const ma5Series = chart.addLineSeries({ color: "#2f80ed", lineWidth: 1, priceLineVisible: false, lastValueVisible: false });
      const ma10Series = chart.addLineSeries({ color: "#c77700", lineWidth: 1, priceLineVisible: false, lastValueVisible: false });
      const ma20Series = chart.addLineSeries({ color: "#7a5cff", lineWidth: 1, priceLineVisible: false, lastValueVisible: false });
      ma5Series.setData(ma5);
      ma10Series.setData(ma10);
      ma20Series.setData(ma20);

      chart.subscribeCrosshairMove((param) => {
        const raw = param.seriesData.get(candleSeries) as CandlestickData<Time> | undefined;
        const volumeRaw = param.seriesData.get(volumeSeries) as HistogramData<Time> | undefined;
        if (!raw) {
          setHover(null);
          return;
        }
        setHover({
          open: raw.open,
          high: raw.high,
          low: raw.low,
          close: raw.close,
          volume: Number(volumeRaw?.value ?? 0)
        });
      });
    }

    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [candleByTime, chartData, chartMode, hasIntradayData, latestCandle, ma5, ma10, ma20, normalizedCandles.length, referencePrice, theme, timeShareData, volumeData]);

  const readout = hover ?? latestCandle;
  const isTimeShare = chartMode === "timeshare";

  return (
    <div className={`chart-wrap ${isTimeShare ? "timeshare-mode" : ""}`}>
      <div className="chart-readout-panel">
        {readoutAction ? <div className="chart-readout-action">{readoutAction}</div> : null}
        <div className="ohlc-readout">
          {readout && (
            <>
              {isTimeShare ? <span>价 {formatPrice(readout.close)}</span> : <span>O {formatPrice(readout.open)}</span>}
              {isTimeShare && referencePrice ? <span>幅 {formatPercent(changeFromReference(readout.close, referencePrice))}</span> : null}
              <span>H {formatPrice(readout.high)}</span>
              <span>L {formatPrice(readout.low)}</span>
              {!isTimeShare ? <span>C {formatPrice(readout.close)}</span> : null}
              <span>V {formatLargeNumber(readout.volume || 0)}</span>
            </>
          )}
        </div>
        {!isTimeShare && latestCandle ? (
          <div className="indicator-readout">
            <span>MA</span>
            {latestMa5 ? <strong className="ma5">MA5:{formatPrice(latestMa5)}</strong> : null}
            {latestMa10 ? <strong className="ma10">MA10:{formatPrice(latestMa10)}</strong> : null}
            {latestMa20 ? <strong className="ma20">MA20:{formatPrice(latestMa20)}</strong> : null}
          </div>
        ) : null}
      </div>
      {normalizedCandles.length ? (
        <>
          {isTimeShare ? <div className="timeshare-flow" aria-hidden="true" /> : null}
          <div className="chart-canvas" ref={containerRef} />
        </>
      ) : (
        <div className="chart-empty">{candles.length ? (isTimeShare ? "暂无有效分时" : "暂无有效K线") : "加载中"}</div>
      )}
    </div>
  );
}

function changeFromReference(price: number, reference: number) {
  if (!Number.isFinite(price) || !Number.isFinite(reference) || reference <= 0) return undefined;
  return ((price - reference) / reference) * 100;
}

function normalizeCandles(candles: Candle[]): NormalizedCandle[] {
  const byTime = new Map<number, NormalizedCandle>();

  for (const candle of candles) {
    const parsed = parseChartTime(candle.time);
    const open = Number(candle.open);
    const high = Number(candle.high);
    const low = Number(candle.low);
    const close = Number(candle.close);
    const volume = Math.max(0, Number(candle.volume) || 0);

    if (!parsed || ![open, high, low, close].every((value) => Number.isFinite(value) && value > 0)) {
      continue;
    }

    const normalizedHigh = Math.max(high, open, close);
    const normalizedLow = Math.min(low, open, close);
    byTime.set(parsed.orderTime, {
      ...candle,
      open,
      high: normalizedHigh,
      low: normalizedLow,
      close,
      volume,
      chartTime: parsed.time,
      orderTime: parsed.orderTime,
      isIntraday: parsed.isIntraday
    });
  }

  return Array.from(byTime.values()).sort((a, b) => a.orderTime - b.orderTime);
}

function parseChartTime(value: string): { time: Time; orderTime: number; isIntraday: boolean } | null {
  const trimmed = value.trim();
  const dateOnly = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (dateOnly) {
    const businessDay = toBusinessDay(dateOnly);
    if (!businessDay) return null;
    return {
      time: businessDay,
      orderTime: Math.floor(Date.UTC(businessDay.year, businessDay.month - 1, businessDay.day) / 1000),
      isIntraday: false
    };
  }

  const dateTime = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
  if (dateTime) {
    const year = Number(dateTime[1]);
    const month = Number(dateTime[2]);
    const day = Number(dateTime[3]);
    const hour = Number(dateTime[4] ?? 0);
    const minute = Number(dateTime[5] ?? 0);
    const second = Number(dateTime[6] ?? 0);
    const timestamp = Math.floor(Date.UTC(year, month - 1, day, hour, minute, second) / 1000);
    if (Number.isFinite(timestamp)) {
      return {
        time: timestamp as UTCTimestamp,
        orderTime: timestamp,
        isIntraday: Boolean(dateTime[4])
      };
    }
  }

  const fallback = new Date(trimmed).getTime();
  if (!Number.isFinite(fallback)) return null;
  const timestamp = Math.floor(fallback / 1000);
  return {
    time: timestamp as UTCTimestamp,
    orderTime: timestamp,
    isIntraday: trimmed.includes(":")
  };
}

function toBusinessDay(match: RegExpMatchArray): BusinessDay | null {
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, month, day };
}

function toCandlestick(candle: NormalizedCandle): CandlestickData<Time> {
  return {
    time: candle.chartTime,
    open: candle.open,
    high: candle.high,
    low: candle.low,
    close: candle.close
  };
}

function toTimeShare(candle: NormalizedCandle): AreaData<Time> {
  return {
    time: candle.chartTime,
    value: candle.close
  };
}

function toVolume(candle: NormalizedCandle): HistogramData<Time> {
  return {
    time: candle.chartTime,
    value: candle.volume,
    color: candle.close >= candle.open ? "rgba(216,79,79,0.32)" : "rgba(34,160,107,0.32)"
  };
}

function calculateMA(candles: NormalizedCandle[], length: number): LineData<Time>[] {
  return candles
    .map((candle, index) => {
      if (index < length - 1) return null;
      const slice = candles.slice(index - length + 1, index + 1);
      const value = slice.reduce((sum, item) => sum + item.close, 0) / length;
      return { time: candle.chartTime, value: Number(value.toFixed(2)) };
    })
    .filter(Boolean) as LineData<Time>[];
}

function timeToOrderTime(time: Time | undefined): number | null {
  if (time === undefined) return null;
  if (typeof time === "number") return time;
  if (typeof time === "string") {
    const parsed = parseChartTime(time);
    return parsed?.orderTime ?? null;
  }
  return Math.floor(Date.UTC(time.year, time.month - 1, time.day) / 1000);
}

function latestLineValue(data: LineData<Time>[]) {
  const latest = data.length ? data[data.length - 1] : null;
  return typeof latest?.value === "number" ? latest.value : null;
}
