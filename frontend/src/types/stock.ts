export type Period = "1d" | "5d" | "1m" | "6m" | "1y";

export interface Quote {
  symbol: string;
  name: string;
  price: number;
  change: number;
  changePercent: number;
  open?: number;
  high?: number;
  low?: number;
  previousClose?: number;
  volume?: number;
  amount?: number;
  timestamp: string;
  source?: string;
  market?: string | null;
  exchange?: string | null;
}

export interface Candle {
  time: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface MarketStatus {
  active: string;
  providers: string[];
  fallback: boolean;
  lastError?: string | null;
}

export interface AIAnalysis {
  answer: string;
  trend: string;
  support: string;
  resistance: string;
  riskLevel: "低" | "中" | "高";
  actionReference: string;
  summary: string;
  disclaimer: string;
  source: string;
  rawOutput?: string | null;
}

export interface AIAnalysisProgress {
  type: "progress";
  stage: string;
  message: string;
  progress: number;
  elapsedSeconds: number;
}

export interface AIEngineSettings {
  provider: string;
  modelName: string;
  baseUrl: string;
  apiKeyConfigured: boolean;
  apiKeyHint?: string | null;
  vibeTradingPath: string;
  envPath: string;
  timeoutSeconds: number;
}

export interface AIEngineSettingsUpdate {
  apiKey?: string;
  clearApiKey?: boolean;
  modelName: string;
  baseUrl: string;
  vibeTradingPath: string;
  timeoutSeconds: number;
}

export interface AIEngineStatus {
  configured: boolean;
  provider: string;
  modelName: string;
  baseUrl: string;
  projectPath: string;
  projectPathExists: boolean;
  installedCliAvailable: boolean;
  sourceCliAvailable: boolean;
  apiBase: string;
  envPath: string;
  message: string;
}
