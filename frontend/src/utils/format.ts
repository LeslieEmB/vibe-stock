import type { Quote } from "../types/stock";

export function formatPrice(value?: number) {
  if (value === undefined || Number.isNaN(value)) return "--";
  if (Math.abs(value) >= 1000) return value.toFixed(1);
  return value.toFixed(2);
}

export function formatPercent(value?: number) {
  if (value === undefined || Number.isNaN(value)) return "--";
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(2)}%`;
}

export function formatChange(value?: number) {
  if (value === undefined || Number.isNaN(value)) return "--";
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(2)}`;
}

export function formatLargeNumber(value?: number) {
  if (value === undefined || Number.isNaN(value)) return "--";
  if (Math.abs(value) >= 100000000) return `${(value / 100000000).toFixed(2)}亿`;
  if (Math.abs(value) >= 10000) return `${(value / 10000).toFixed(2)}万`;
  return value.toFixed(0);
}

export function changeClass(value?: number) {
  if (!value) return "price-flat";
  return value > 0 ? "price-up" : "price-down";
}

export function formatMarketLabel(quote?: Pick<Quote, "symbol" | "market" | "exchange"> | null) {
  if (!quote) return "市场";
  if (quote.market === "US") return exchangeDisplay(quote.exchange) || "美股";
  if (quote.market === "HK") return "港股";
  if (quote.market === "CN") return exchangeDisplay(quote.exchange) || inferAshareLabel(quote.symbol);
  return inferAshareLabel(quote.symbol);
}

function exchangeDisplay(exchange?: string | null) {
  if (!exchange) return "";
  return (
    {
      SSE_MAIN: "沪主板",
      SSE_STAR: "科创板",
      SSE_FUND: "沪基金",
      SZSE_MAIN: "深主板",
      SZSE_CHINEXT: "创业板",
      BSE: "北交所",
      HKEX: "港股",
      NMS: "美股 NASDAQ",
      NAS: "美股 NASDAQ",
      NYQ: "美股 NYSE",
      ASE: "美股 AMEX",
      PNK: "美股 OTC",
      US: "美股"
    } as Record<string, string>
  )[exchange] || exchange;
}

function inferAshareLabel(symbol?: string) {
  const code = symbol?.trim() ?? "";
  if (/^688/.test(code)) return "科创板";
  if (/^(600|601|603|605|900)/.test(code)) return "沪主板";
  if (/^(000|001|002|003)/.test(code)) return "深主板";
  if (/^300/.test(code)) return "创业板";
  if (/^(430|83|87|88)/.test(code)) return "北交所";
  if (/^\d{5}$/.test(code)) return "港股";
  if (/^[A-Z]/.test(code)) return "美股";
  return "A股";
}
