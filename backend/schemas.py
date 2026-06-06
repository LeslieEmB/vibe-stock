from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class Quote(BaseModel):
    symbol: str
    name: str
    price: float
    change: float
    changePercent: float
    open: float | None = None
    high: float | None = None
    low: float | None = None
    previousClose: float | None = None
    volume: float | None = None
    amount: float | None = None
    timestamp: str
    source: str = "unknown"
    market: str | None = None
    exchange: str | None = None


class Candle(BaseModel):
    time: str
    open: float
    high: float
    low: float
    close: float
    volume: float


class AnalyzeRequest(BaseModel):
    symbol: str = Field(..., min_length=1)
    name: str = Field(..., min_length=1)
    question: str = Field("帮我判断一下当前趋势。", min_length=1)


class AIAnalysis(BaseModel):
    answer: str
    trend: str
    support: str
    resistance: str
    riskLevel: Literal["低", "中", "高"]
    actionReference: str
    summary: str
    disclaimer: str = "仅供个人研究和学习，不构成投资建议。"
    source: str = "mock"
    rawOutput: str | None = None


class AIEngineSettingsResponse(BaseModel):
    provider: str = "deepseek"
    modelName: str = "deepseek-v4-pro"
    baseUrl: str = "https://api.deepseek.com/v1"
    apiKeyConfigured: bool = False
    apiKeyHint: str | None = None
    vibeTradingPath: str
    envPath: str
    timeoutSeconds: int = 8


class AIEngineSettingsUpdate(BaseModel):
    apiKey: str | None = None
    clearApiKey: bool = False
    modelName: str = "deepseek-v4-pro"
    baseUrl: str = "https://api.deepseek.com/v1"
    vibeTradingPath: str | None = None
    timeoutSeconds: int = Field(8, ge=2, le=180)


class AIEngineStatus(BaseModel):
    configured: bool
    provider: str
    modelName: str
    baseUrl: str
    projectPath: str
    projectPathExists: bool
    installedCliAvailable: bool
    sourceCliAvailable: bool
    apiBase: str
    envPath: str
    message: str


class MarketStatus(BaseModel):
    active: str
    providers: list[str]
    fallback: bool
    lastError: str | None = None
