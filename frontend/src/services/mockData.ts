import type { AIAnalysis, Candle, Period, Quote } from "../types/stock";

const STOCKS = [
  { symbol: "600637", name: "东方明珠", base: 8.84, bias: -0.18, market: "CN" },
  { symbol: "600519", name: "贵州茅台", base: 1448.5, bias: 0.35, market: "CN" },
  { symbol: "002436", name: "兴森科技", base: 12.42, bias: 0.82, market: "CN" },
  { symbol: "000001", name: "平安银行", base: 10.91, bias: -0.12, market: "CN" },
  { symbol: "00700", name: "腾讯控股", base: 381.2, bias: 0.46, market: "HK" },
  { symbol: "AAPL", name: "Apple", base: 198.1, bias: 0.28, market: "US" },
  { symbol: "NVDA", name: "NVIDIA", base: 146.7, bias: 1.18, market: "US" }
];

const PERIOD_CONFIG: Record<Period, { points: number; stepMs: number }> = {
  "1d": { points: 96, stepMs: 5 * 60 * 1000 },
  "5d": { points: 120, stepMs: 60 * 60 * 1000 },
  "1m": { points: 120, stepMs: 6 * 60 * 60 * 1000 },
  "6m": { points: 150, stepMs: 24 * 60 * 60 * 1000 },
  "1y": { points: 220, stepMs: 24 * 60 * 60 * 1000 }
};

function hashString(input: string) {
  let hash = 1779033703 ^ input.length;
  for (let i = 0; i < input.length; i += 1) {
    hash = Math.imul(hash ^ input.charCodeAt(i), 3432918353);
    hash = (hash << 13) | (hash >>> 19);
  }
  return hash >>> 0;
}

function mulberry32(seed: number) {
  return () => {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function getStock(symbol: string) {
  return STOCKS.find((item) => item.symbol.toUpperCase() === symbol.toUpperCase()) ?? {
    symbol: symbol.toUpperCase(),
    name: symbol.toUpperCase(),
    base: 24.8,
    bias: 0.1,
    market: "CN"
  };
}

export function mockSearch(query: string): Quote[] {
  const text = query.trim().toLowerCase();
  const matches = text
    ? STOCKS.filter((item) => item.symbol.toLowerCase().includes(text) || item.name.toLowerCase().includes(text))
    : STOCKS.slice(0, 6);
  return matches.map((item) => mockQuote(item.symbol));
}

export function mockCandles(symbol: string, period: Period, limit = 300): Candle[] {
  const stock = getStock(symbol);
  const config = PERIOD_CONFIG[period];
  const count = Math.min(config.points, limit);
  const random = mulberry32(hashString(`${stock.symbol}:${period}:vibestock`));
  const now = Date.now();
  let price = stock.base;
  const candles: Candle[] = [];

  for (let index = 0; index < count; index += 1) {
    const drift = (stock.bias * (index / Math.max(count - 1, 1))) / 100;
    const wave = Math.sin(index / 7.5) * 0.006 + Math.cos(index / 17) * 0.004;
    const shock = random() * 0.024 - 0.012;
    const open = price;
    const close = Math.max(0.01, open * (1 + drift / count + wave + shock));
    const high = Math.max(open, close) * (1 + random() * 0.011 + 0.001);
    const low = Math.min(open, close) * (1 - (random() * 0.011 + 0.001));
    const volumeBase = stock.market === "US" ? 1800000 : 850000;
    const volume = volumeBase * (1 + random() * 2.6) * (1 + Math.abs(shock) * 12);
    candles.push({
      time: new Date(now - (count - 1 - index) * config.stepMs).toISOString(),
      open: Number(open.toFixed(2)),
      high: Number(high.toFixed(2)),
      low: Number(low.toFixed(2)),
      close: Number(close.toFixed(2)),
      volume: Math.round(volume)
    });
    price = close;
  }
  return candles;
}

export function mockQuote(symbol: string): Quote {
  const stock = getStock(symbol);
  const candles = mockCandles(stock.symbol, "1d", 96);
  const last = candles[candles.length - 1];
  const previous = candles[candles.length - 2] ?? last;
  const change = last.close - previous.close;
  const changePercent = previous.close ? (change / previous.close) * 100 : 0;
  return {
    symbol: stock.symbol,
    name: stock.name,
    price: Number(last.close.toFixed(2)),
    change: Number(change.toFixed(2)),
    changePercent: Number(changePercent.toFixed(2)),
    open: candles[0]?.open,
    high: Math.max(...candles.map((item) => item.high)),
    low: Math.min(...candles.map((item) => item.low)),
    previousClose: previous.close,
    volume: candles.reduce((sum, item) => sum + item.volume, 0),
    amount: last.close * last.volume,
    timestamp: new Date().toISOString(),
    source: "frontend-mock",
    market: stock.market,
    exchange: exchangeForStock(stock.symbol, stock.market)
  };
}

function exchangeForStock(symbol: string, market: string) {
  if (market === "US") return "US";
  if (market === "HK") return "HKEX";
  if (symbol.startsWith("688")) return "SSE_STAR";
  if (/^(600|601|603|605|900)/.test(symbol)) return "SSE_MAIN";
  if (/^(000|001|002|003)/.test(symbol)) return "SZSE_MAIN";
  if (symbol.startsWith("300")) return "SZSE_CHINEXT";
  return "CN_A";
}

export function mockAnalysis(quote: Quote, candles: Candle[], question: string): AIAnalysis {
  const recent = candles.slice(-30);
  const closes = recent.map((item) => item.close);
  const price = quote.price;
  const ma5 = average(closes.slice(-5)) || price;
  const ma20 = average(closes.slice(-20)) || price;
  const support = Math.min(...recent.map((item) => item.low));
  const resistance = Math.max(...recent.map((item) => item.high));
  const volatility = price ? ((resistance - support) / price) * 100 : 0;
  const trend = price > ma5 && ma5 > ma20 ? "上涨" : price < ma5 && ma5 < ma20 ? "下跌" : "震荡";
  const riskLevel = volatility > 9 || Math.abs(quote.changePercent) > 4 ? "高" : volatility > 4.5 ? "中" : "低";
  const actionReference =
    question.includes("加仓") && riskLevel !== "低"
      ? "谨慎加仓，优先等待支撑位附近企稳"
      : trend === "上涨"
        ? "继续观察，回踩不破均线可考虑轻仓"
        : trend === "下跌"
        ? "减仓或保持谨慎，不建议盲目加仓"
        : "观察为主，等待放量突破或回踩确认";
  if (isExternalInfoQuestion(question)) {
    const answer = `${quote.name}这个问题需要公司业务、公告、财报或新闻等资料，但当前只拿到了价格、涨跌幅和K线，我不能编造外部信息。仅从盘面看，短线风险为${riskLevel}，支撑可先看 ${support.toFixed(2)} 附近，压力看 ${resistance.toFixed(2)} 附近；如果你要判断基本面，建议补充公告、财报或行业信息后再分析。`;
    return {
      answer,
      trend: "信息不足",
      support: `${support.toFixed(2)} 附近`,
      resistance: `${resistance.toFixed(2)} 附近`,
      riskLevel,
      actionReference: "补充基本面信息后再判断，盘面层面先观察关键位",
      summary: `当前数据不足以回答基本面问题，只能给出${quote.name}的盘面风险边界。`,
      disclaimer: "仅供个人研究和学习，不构成投资建议。",
      source: "frontend-mock"
    };
  }
  const summary = `${quote.name}当前价格在 MA5 ${ma5.toFixed(2)} 与 MA20 ${ma20.toFixed(2)}附近，短线更适合按关键位观察。`;
  const answer = `${quote.name}当前走势更偏向${trend}，价格在 MA5 ${ma5.toFixed(2)} 与 MA20 ${ma20.toFixed(2)}附近运行，下方支撑可先看 ${support.toFixed(2)} 附近，上方压力看 ${resistance.toFixed(2)} 附近，短线风险为${riskLevel}。操作上建议${actionReference}，整体更适合围绕关键位观察确认，不宜用单一信号做决定。`;
  return {
    answer,
    trend,
    support: `${support.toFixed(2)} 附近`,
    resistance: `${resistance.toFixed(2)} 附近`,
    riskLevel,
    actionReference,
    summary,
    disclaimer: "仅供个人研究和学习，不构成投资建议。",
    source: "frontend-mock"
  };
}

function average(values: number[]) {
  if (!values.length) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function isExternalInfoQuestion(question: string) {
  return /公司|业务|财报|公告|新闻|行业|基本面|做什么|主营/.test(question);
}
