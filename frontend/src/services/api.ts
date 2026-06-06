import type {
  AIAnalysis,
  AIAnalysisProgress,
  AIEngineSettings,
  AIEngineSettingsUpdate,
  AIEngineStatus,
  Candle,
  MarketStatus,
  Period,
  Quote
} from "../types/stock";
import { mockAnalysis, mockCandles, mockQuote } from "./mockData";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8002";
const searchCache = new Map<string, Quote[]>();

async function request<T>(path: string, init?: RequestInit, timeoutMs = 7000, externalSignal?: AbortSignal): Promise<T> {
  const controller = new AbortController();
  const abortRequest = () => controller.abort();
  if (externalSignal?.aborted) controller.abort();
  externalSignal?.addEventListener("abort", abortRequest, { once: true });
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(init?.headers ?? {})
      },
      signal: controller.signal
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    return (await response.json()) as T;
  } finally {
    window.clearTimeout(timer);
    externalSignal?.removeEventListener("abort", abortRequest);
  }
}

export async function searchStocks(query: string, signal?: AbortSignal): Promise<Quote[]> {
  const text = query.trim();
  if (!text) return [];
  const cacheKey = text.toLowerCase();
  const cached = searchCache.get(cacheKey);
  if (cached) return cached;
  try {
    const results = await request<Quote[]>(`/api/search?q=${encodeURIComponent(text)}`, undefined, 5200, signal);
    searchCache.set(cacheKey, results);
    return results;
  } catch {
    if (signal?.aborted) return [];
    return [];
  }
}

export async function fetchQuote(symbol: string): Promise<Quote> {
  try {
    return await request<Quote>(`/api/quote/${encodeURIComponent(symbol)}`);
  } catch {
    return mockQuote(symbol);
  }
}

export async function fetchCandles(symbol: string, period: Period): Promise<Candle[]> {
  try {
    const candles = await request<Candle[]>(`/api/candles/${encodeURIComponent(symbol)}?period=${period}&limit=${limitForPeriod(period)}`);
    if (period === "5d" && !isReliableFiveDayTimeshare(candles)) {
      throw new Error("5日分时数据暂未稳定，已保留上一版走势");
    }
    return candles;
  } catch (error) {
    if (period === "5d") {
      throw error instanceof Error ? error : new Error("5日分时刷新失败，已保留上一版走势");
    }
    return mockCandles(symbol, period);
  }
}

function limitForPeriod(period: Period) {
  if (period === "5d") return 1300;
  if (period === "1d") return 320;
  return 300;
}

function isReliableFiveDayTimeshare(candles: Candle[]) {
  if (candles.length < 200) return false;

  const timestamps = candles
    .map((item) => parseCandleTimestamp(item.time))
    .filter((value): value is number => value !== null)
    .sort((a, b) => a - b);
  if (timestamps.length < Math.min(200, Math.floor(candles.length * 0.9))) return false;

  const tradingDays = new Set(candles.map((item) => item.time.slice(0, 10)).filter(Boolean));
  if (tradingDays.size < 2) return false;

  const minuteGaps = timestamps
    .slice(1)
    .map((timestamp, index) => (timestamp - timestamps[index]) / 60000)
    .filter((gap) => gap > 0 && gap < 90)
    .sort((a, b) => a - b);
  if (!minuteGaps.length) return false;
  const medianGap = minuteGaps[Math.floor(minuteGaps.length / 2)];
  if (medianGap > 5) return false;

  return candles.every((item) => item.close > 0 && item.high > 0 && item.low > 0);
}

function parseCandleTimestamp(value: string) {
  const normalized = value.trim().replace(" ", "T");
  if (!normalized.includes(":")) return null;
  const timestamp = Date.parse(normalized);
  return Number.isFinite(timestamp) ? timestamp : null;
}

export async function fetchMarketStatus(): Promise<MarketStatus> {
  try {
    return await request<MarketStatus>("/api/market/status", undefined, 5000);
  } catch {
    return {
      active: "mock",
      providers: ["mock"],
      fallback: true,
      lastError: "market status unavailable"
    };
  }
}

type AIStreamEvent =
  | AIAnalysisProgress
  | {
      type: "result";
      result: AIAnalysis;
      elapsedSeconds: number;
    }
  | {
      type: "error";
      message: string;
      elapsedSeconds?: number;
    };

export async function analyzeStock(
  quote: Quote,
  candles: Candle[],
  question: string,
  onProgress?: (progress: AIAnalysisProgress) => void,
  signal?: AbortSignal
): Promise<AIAnalysis> {
  try {
    return await analyzeStockStream(quote, question, onProgress, signal);
  } catch (error) {
    if (isAbortError(error, signal)) {
      throw new Error("已取消本次分析");
    }
    // Keep the original non-streaming endpoint as a compatibility fallback.
  }

  try {
    return await request<AIAnalysis>(
      "/api/ai/analyze",
      {
        method: "POST",
        body: JSON.stringify({
          symbol: quote.symbol,
          name: quote.name,
          question
        })
      },
      120000,
      signal
    );
  } catch (error) {
    if (isAbortError(error, signal)) {
      throw new Error("已取消本次分析");
    }
    return mockAnalysis(quote, candles, question);
  }
}

async function analyzeStockStream(
  quote: Quote,
  question: string,
  onProgress?: (progress: AIAnalysisProgress) => void,
  signal?: AbortSignal
): Promise<AIAnalysis> {
  const controller = new AbortController();
  const abortRequest = () => controller.abort();
  if (signal?.aborted) controller.abort();
  signal?.addEventListener("abort", abortRequest, { once: true });
  const timer = window.setTimeout(() => controller.abort(), 125000);
  try {
    const response = await fetch(`${API_BASE}/api/ai/analyze/stream`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        symbol: quote.symbol,
        name: quote.name,
        question
      }),
      signal: controller.signal
    });

    if (!response.ok || !response.body) {
      throw new Error(`HTTP ${response.status}`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const events = buffer.split("\n\n");
      buffer = events.pop() ?? "";

      for (const eventText of events) {
        const result = handleStreamEvent(eventText, onProgress);
        if (result) {
          await reader.cancel().catch(() => undefined);
          return result;
        }
      }
    }

    if (buffer.trim()) {
      const result = handleStreamEvent(buffer, onProgress);
      if (result) return result;
    }

    throw new Error("Empty stream");
  } finally {
    window.clearTimeout(timer);
    signal?.removeEventListener("abort", abortRequest);
  }
}

function handleStreamEvent(eventText: string, onProgress?: (progress: AIAnalysisProgress) => void): AIAnalysis | null {
  const data = eventText
    .split("\n")
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.replace(/^data:\s?/, ""))
    .join("\n")
    .trim();

  if (!data) return null;

  const event = JSON.parse(data) as AIStreamEvent;
  if (event.type === "progress") {
    onProgress?.(event);
    return null;
  }
  if (event.type === "result") {
    return event.result;
  }
  throw new Error(event.message || "分析失败");
}

function isAbortError(error: unknown, signal?: AbortSignal) {
  return signal?.aborted || (error instanceof DOMException && error.name === "AbortError");
}

export async function fetchAISettings(): Promise<AIEngineSettings> {
  return request<AIEngineSettings>("/api/ai/settings");
}

export async function saveAISettings(payload: AIEngineSettingsUpdate): Promise<AIEngineSettings> {
  return request<AIEngineSettings>(
    "/api/ai/settings",
    {
      method: "PUT",
      body: JSON.stringify(payload)
    },
    10000
  );
}

export async function fetchAIStatus(): Promise<AIEngineStatus> {
  return request<AIEngineStatus>("/api/ai/status");
}
