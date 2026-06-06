from __future__ import annotations

import asyncio
import json
import time
from collections.abc import AsyncIterator
from statistics import mean

from fastapi import FastAPI, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse

from prompts.stock_analysis_prompt import STOCK_ANALYSIS_PROMPT
from providers.factory import build_market_data_service
from schemas import AIAnalysis, AIEngineSettingsResponse, AIEngineSettingsUpdate, AIEngineStatus, AnalyzeRequest, Candle, MarketStatus, Quote
from services.analysis_parser import merge_vibe_analysis
from services.ai_settings import build_ai_settings_response, save_ai_settings
from services.vibe_trading_client import VibeTradingClient

app = FastAPI(title="VibeStock API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

market_data = build_market_data_service()
vibe_trading = VibeTradingClient()

ANALYSIS_STAGES = [
    (0.0, "准备行情", "正在读取最新报价与K线", 0.12),
    (2.0, "启动本地引擎", "正在调用本机 Vibe-Trading", 0.28),
    (8.0, "等待模型", "DeepSeek 正在生成分析", 0.52),
    (45.0, "整理结论", "正在清洗输出并生成摘要", 0.82),
]


@app.get("/api/health")
def health():
    return {"status": "ok", "service": "VibeStock API", "provider": market_data.last_source}


@app.get("/api/market/status", response_model=MarketStatus)
def market_status():
    return market_data.status()


@app.get("/api/ai/settings", response_model=AIEngineSettingsResponse)
def get_ai_settings():
    return build_ai_settings_response()


@app.put("/api/ai/settings", response_model=AIEngineSettingsResponse)
def update_ai_settings(payload: AIEngineSettingsUpdate):
    return save_ai_settings(payload)


@app.get("/api/ai/status", response_model=AIEngineStatus)
def get_ai_status():
    return vibe_trading.status()


@app.get("/api/search", response_model=list[Quote])
def search(q: str = Query("", alias="q")):
    return market_data.search(q)


@app.get("/api/quote/{symbol}", response_model=Quote)
def quote(symbol: str):
    return market_data.quote(symbol)


@app.get("/api/candles/{symbol}", response_model=list[Candle])
def candles(symbol: str, period: str = "1d", limit: int = Query(300, ge=20, le=1600)):
    return market_data.candles(symbol, period=period, limit=limit)


@app.post("/api/ai/analyze", response_model=AIAnalysis)
async def analyze(payload: AnalyzeRequest):
    return await _run_analysis(payload)


@app.post("/api/ai/analyze/stream")
async def analyze_stream(payload: AnalyzeRequest):
    return StreamingResponse(
        _analysis_event_stream(payload),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


async def _run_analysis(payload: AnalyzeRequest) -> AIAnalysis:
    stock_quote = market_data.quote(payload.symbol)
    stock_candles = market_data.candles(payload.symbol, period="1m", limit=80)
    compact_candles = [c.model_dump() for c in stock_candles[-30:]]
    prompt = STOCK_ANALYSIS_PROMPT.format(
        symbol=payload.symbol,
        name=payload.name,
        price=stock_quote.price,
        change_percent=f"{stock_quote.changePercent:.2f}%",
        candles=compact_candles,
        question=payload.question,
    )
    vibe_result = await vibe_trading.analyze(prompt)
    fallback = _derive_analysis(stock_quote, stock_candles, payload.question)
    analysis, used_vibe_output = merge_vibe_analysis(vibe_result.text, fallback)
    analysis.source = vibe_result.source if used_vibe_output else fallback.source
    analysis.rawOutput = vibe_result.text
    return analysis


async def _analysis_event_stream(payload: AnalyzeRequest) -> AsyncIterator[str]:
    task = asyncio.create_task(_run_analysis(payload))
    started_at = time.monotonic()

    try:
        yield _sse_event("progress", _progress_payload(started_at))
        while not task.done():
            await asyncio.sleep(1.0)
            yield _sse_event("progress", _progress_payload(started_at))

        analysis = await task
        yield _sse_event(
            "result",
            {
                "type": "result",
                "result": analysis.model_dump(mode="json"),
                "elapsedSeconds": max(1, round(time.monotonic() - started_at)),
            },
        )
    except asyncio.CancelledError:
        if not task.done():
            task.cancel()
        raise
    except Exception:
        if not task.done():
            task.cancel()
        yield _sse_event(
            "error",
            {
                "type": "error",
                "message": "分析失败，请稍后重试。",
                "elapsedSeconds": max(1, round(time.monotonic() - started_at)),
            },
        )


def _progress_payload(started_at: float) -> dict[str, object]:
    elapsed = max(0.0, time.monotonic() - started_at)
    stage = ANALYSIS_STAGES[0]
    for candidate in ANALYSIS_STAGES:
        if elapsed >= candidate[0]:
            stage = candidate
    progress = min(0.94, stage[3] + elapsed * 0.006)
    return {
        "type": "progress",
        "stage": stage[1],
        "message": stage[2],
        "progress": round(progress, 2),
        "elapsedSeconds": round(elapsed),
    }


def _sse_event(event: str, payload: dict[str, object]) -> str:
    return f"event: {event}\ndata: {json.dumps(payload, ensure_ascii=False)}\n\n"


def _derive_analysis(stock_quote: Quote, candles: list[Candle], question: str) -> AIAnalysis:
    recent = candles[-30:] if len(candles) >= 30 else candles
    closes = [c.close for c in recent]
    highs = [c.high for c in recent]
    lows = [c.low for c in recent]
    price = stock_quote.price
    ma5 = mean(closes[-5:]) if len(closes) >= 5 else price
    ma20 = mean(closes[-20:]) if len(closes) >= 20 else mean(closes)
    support = min(lows[-20:] if len(lows) >= 20 else lows)
    resistance = max(highs[-20:] if len(highs) >= 20 else highs)
    volatility = ((resistance - support) / price) * 100 if price else 0

    if price > ma5 > ma20 and stock_quote.changePercent >= 0:
        trend = "上涨"
    elif price < ma5 < ma20 and stock_quote.changePercent <= 0:
        trend = "下跌"
    elif abs(price - ma20) / price < 0.018:
        trend = "震荡"
    else:
        trend = "不明确"

    if volatility > 9 or abs(stock_quote.changePercent) > 4:
        risk = "高"
    elif volatility > 4.5 or abs(stock_quote.changePercent) > 1.8:
        risk = "中"
    else:
        risk = "低"

    if trend == "上涨" and risk != "高":
        action = "继续观察，回踩不破均线可考虑轻仓"
    elif trend == "震荡":
        action = "观察为主，等待放量突破或回踩确认"
    elif trend == "下跌":
        action = "减仓或保持谨慎，不建议盲目加仓"
    else:
        action = "谨慎观察，不建议追高"

    if "加仓" in question and risk != "低":
        action = "谨慎加仓，优先等待支撑位附近企稳"
    if "风险" in question and risk == "高":
        action = "短线风险偏高，控制仓位并等待波动收敛"

    if _is_external_info_question(question):
        answer = (
            f"这个问题需要公司业务、公告、财报或新闻等资料，但当前只提供了{stock_quote.name}的价格、涨跌幅和K线，"
            f"我不能编造外部信息。仅从盘面看，当前价格{price:.2f}，短线风险为{risk}，支撑可先看{support:.2f}附近，"
            f"压力看{resistance:.2f}附近；如果你要判断基本面，建议补充公告、财报或行业信息后再分析。"
        )
        summary = f"当前数据不足以回答基本面问题，只能给出{stock_quote.name}的盘面风险边界。"
        return AIAnalysis(
            answer=answer,
            trend="信息不足",
            support=f"{support:.2f} 附近",
            resistance=f"{resistance:.2f} 附近",
            riskLevel=risk,
            actionReference="补充基本面信息后再判断，盘面层面先观察关键位",
            summary=summary,
            source="local-heuristic",
        )

    summary = (
        f"{stock_quote.name}当前价格在MA5 {ma5:.2f} 与MA20 {ma20:.2f}附近运行，"
        f"趋势判断为{trend}，短线更适合按支撑/压力位做观察。"
    )
    answer = (
        f"{stock_quote.name}当前更偏向{trend}，价格在MA5 {ma5:.2f}与MA20 {ma20:.2f}附近运行，"
        f"下方支撑先看{support:.2f}附近，上方压力看{resistance:.2f}附近。"
        f"短线风险为{risk}，操作上更适合{action}，不要只凭单一信号做决定。"
    )

    return AIAnalysis(
        answer=answer,
        trend=trend,
        support=f"{support:.2f} 附近",
        resistance=f"{resistance:.2f} 附近",
        riskLevel=risk,
        actionReference=action,
        summary=summary,
        source="local-heuristic",
    )


def _is_external_info_question(question: str) -> bool:
    return any(keyword in question for keyword in ("公司", "业务", "财报", "公告", "新闻", "行业", "基本面", "做什么", "主营"))
