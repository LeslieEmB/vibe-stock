import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Activity, Send, Sparkles, X } from "lucide-react";
import type { AIAnalysis, AIAnalysisProgress, Candle, Quote } from "../../types/stock";
import { analyzeStock } from "../../services/api";
import { usePanelAnimation } from "../../hooks/usePanelAnimation";
import { AIResultCard } from "./AIResultCard";
import { AIEngineSettings } from "./AIEngineSettings";
import aiLogo from "../../assets/vibestock-ai.png";

interface AIPanelProps {
  quote: Quote | null;
  candles: Candle[];
}

const LOADING_STAGES = ["准备行情", "启动本地引擎", "等待模型", "整理结论"];
const QUESTION_PRESETS = ["现在能不能追？", "主要风险在哪里？", "如果已经持有怎么观察？", "为什么今天偏弱？"];

export function AIPanel({ quote, candles }: AIPanelProps) {
  const [question, setQuestion] = useState("帮我判断一下当前趋势。");
  const [submittedQuestion, setSubmittedQuestion] = useState("帮我判断一下当前趋势。");
  const [result, setResult] = useState<AIAnalysis | null>(null);
  const [loading, setLoading] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [analysisDuration, setAnalysisDuration] = useState<number | null>(null);
  const [progress, setProgress] = useState<AIAnalysisProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const mainScrollRef = useRef<HTMLDivElement | null>(null);
  const analysisAbortRef = useRef<AbortController | null>(null);
  const animationState = loading ? "loading" : result ? "result" : error ? "error" : "idle";

  usePanelAnimation(panelRef, animationState);

  useEffect(() => {
    if (!loading) return undefined;
    setElapsedSeconds(0);
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      setElapsedSeconds(Math.max(1, Math.round((Date.now() - startedAt) / 1000)));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [loading]);

  useEffect(() => {
    return () => analysisAbortRef.current?.abort();
  }, []);

  useEffect(() => {
    if (!loading && !result && !error) return;
    mainScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  }, [loading, result, error]);

  const canAnalyze = Boolean(quote && candles.length && !loading);
  const buttonText = loading ? "分析中" : "AI 分析";

  async function handleAnalyze() {
    if (!quote || !candles.length) return;
    const nextQuestion = question.trim() || "帮我判断一下当前趋势。";
    analysisAbortRef.current?.abort();
    const controller = new AbortController();
    analysisAbortRef.current = controller;
    const startedAt = Date.now();
    let latestElapsedSeconds = 0;
    setLoading(true);
    setAnalysisDuration(null);
    setProgress(null);
    setError(null);
    setResult(null);
    setSubmittedQuestion(nextQuestion);
    try {
      const next = await analyzeStock(quote, candles, nextQuestion, (nextProgress) => {
        latestElapsedSeconds = nextProgress.elapsedSeconds;
        setProgress(nextProgress);
      }, controller.signal);
      setResult(next);
      setAnalysisDuration(Math.max(latestElapsedSeconds, Math.max(1, Math.round((Date.now() - startedAt) / 1000))));
    } catch (err) {
      setError(err instanceof Error ? err.message : "分析失败");
    } finally {
      if (analysisAbortRef.current === controller) {
        analysisAbortRef.current = null;
        setLoading(false);
      }
    }
  }

  function handleCancelAnalysis() {
    analysisAbortRef.current?.abort();
    analysisAbortRef.current = null;
    setLoading(false);
    setProgress(null);
    setError("已取消本次分析");
  }

  function handleQuestionKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    if (canAnalyze) void handleAnalyze();
  }

  function applyPreset(nextQuestion: string) {
    setQuestion(nextQuestion);
    setError(null);
  }

  return (
    <div className="ai-panel" ref={panelRef}>
      <div className="ai-head">
        <span className="ai-icon">
          <img src={aiLogo} alt="" />
        </span>
        <div>
          <strong>AI 分析</strong>
          <small>{quote ? `${quote.name} ${quote.symbol}` : "等待股票"} · 基于香港大学开源 AI 项目 Vibe-Trading</small>
        </div>
        <span className="ai-state-dot" />
      </div>

      <div className="ai-question-box">
        <textarea
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          onKeyDown={handleQuestionKeyDown}
          rows={4}
        />
        <div className="ai-question-presets">
          {QUESTION_PRESETS.map((item) => (
            <button type="button" key={item} onClick={() => applyPreset(item)} disabled={loading}>
              {item}
            </button>
          ))}
        </div>
        <div className="ai-compose-footer">
          <span>{quote ? `${quote.symbol} · ${candles.length} K线` : "等待标的"}</span>
          <div className="ai-compose-actions">
            {loading ? (
              <button className="secondary-button danger" type="button" onClick={handleCancelAnalysis}>
                <X size={14} />
                <span>取消</span>
              </button>
            ) : null}
            <button className="primary-button" type="button" onClick={handleAnalyze} disabled={!canAnalyze}>
              {loading ? <Sparkles size={14} /> : <Send size={14} />}
              <span>{buttonText}</span>
            </button>
          </div>
        </div>
      </div>

      <div className="ai-main-scroll" ref={mainScrollRef}>
        {!quote && <div className="ai-muted">选择股票后可进行 AI 分析</div>}

        {loading && <AnalysisProgress progress={progress} elapsedSeconds={elapsedSeconds} />}

        {error && <div className="ai-error">{error}</div>}
        {result && <AIResultCard result={result} durationSeconds={analysisDuration} question={submittedQuestion} />}
      </div>

      <div className="ai-settings-zone">
        <AIEngineSettings />
      </div>
    </div>
  );
}

function AnalysisProgress({ progress, elapsedSeconds }: { progress: AIAnalysisProgress | null; elapsedSeconds: number }) {
  const fallbackStage = elapsedSeconds < 2 ? 0 : elapsedSeconds < 8 ? 1 : elapsedSeconds < 45 ? 2 : 3;
  const progressStage = progress ? LOADING_STAGES.indexOf(progress.stage) : -1;
  const activeStage = progressStage >= 0 ? progressStage : fallbackStage;
  const progressPercent = progress ? Math.min(94, Math.max(8, progress.progress <= 1 ? progress.progress * 100 : progress.progress)) : Math.min(94, 12 + elapsedSeconds * 1.4);
  const displaySeconds = progress?.elapsedSeconds ?? elapsedSeconds;
  const headline = progress?.stage ?? "本地分析运行中";
  const detail = progress?.message ?? "正在等待本机引擎返回";

  return (
    <div className="ai-progress-card" data-ai-loading>
      <div className="ai-progress-head">
        <span className="ai-progress-icon">
          <Activity size={15} />
        </span>
        <div>
          <strong>{headline}</strong>
          <small>
            {detail} · {displaySeconds ? `${displaySeconds}s` : "刚刚开始"}
          </small>
        </div>
      </div>

      <div className="ai-progress-track" aria-hidden="true">
        <span style={{ width: `${progressPercent}%` }} />
      </div>

      <div className="ai-progress-steps">
        {LOADING_STAGES.map((stage, index) => (
          <span key={stage} className={index <= activeStage ? "active" : undefined}>
            {stage}
          </span>
        ))}
      </div>
    </div>
  );
}
