import { Clock3, ShieldCheck, Sparkles } from "lucide-react";
import type { AIAnalysis } from "../../types/stock";

interface AIResultCardProps {
  result: AIAnalysis;
  durationSeconds?: number | null;
  question?: string;
}

export function AIResultCard({ result, durationSeconds, question = "" }: AIResultCardProps) {
  const answer = normalizeAnswerText(result.answer || result.summary);
  const paragraphs = toReadableParagraphs(answer);
  const sourceLabel = formatSource(result.source);
  const riskClass = result.riskLevel === "高" ? "high" : result.riskLevel === "低" ? "low" : "mid";
  const title = resultTitle(question, result);
  const showMarketChips = shouldShowMarketChips(question);

  return (
    <div className="ai-result">
      <article className={`ai-answer-card risk-${riskClass}`} data-ai-result-block>
        <header className="ai-answer-head">
          <div>
            <span className="ai-answer-kicker">
              <Sparkles size={12} />
              {showMarketChips ? "研究摘要" : "问题回应"}
            </span>
            <strong>{title}</strong>
          </div>
          <div className="ai-answer-meta">
            <small>{sourceLabel}</small>
            {durationSeconds ? (
              <small>
                <Clock3 size={11} />
                {durationSeconds}s
              </small>
            ) : null}
          </div>
        </header>
        <div className="ai-answer-body">
          {paragraphs.map((paragraph) => (
            <p className="ai-answer-text" key={paragraph}>
              {paragraph}
            </p>
          ))}
        </div>
        {showMarketChips ? (
          <div className="ai-answer-chips" aria-label="关键分析信息">
            <span className={`risk-chip ${riskClass}`}>
              <ShieldCheck size={12} />
              风险 {result.riskLevel}
            </span>
            <span>支撑 {result.support || "--"}</span>
            <span>压力 {result.resistance || "--"}</span>
          </div>
        ) : null}
      </article>
      <p className="ai-disclaimer" data-ai-result-block>
        {result.disclaimer}
      </p>
    </div>
  );
}

function resultTitle(question: string, result: AIAnalysis) {
  const text = question.trim();
  if (/风险|回撤|止损|亏|危险/.test(text)) return "风险观察";
  if (/买|卖|加仓|减仓|仓位|操作|追|持有/.test(text)) return "操作参考";
  if (/为什么|原因|异动|跌|涨|强|弱/.test(text)) return "盘面解释";
  if (/公司|业务|财报|公告|新闻|行业|基本面/.test(text)) return "信息边界";
  if (/趋势|走势|支撑|压力|短线|中线|K线|均线/.test(text)) return result.trend || "走势判断";
  return "问题回应";
}

function shouldShowMarketChips(question: string) {
  if (!question.trim()) return true;
  if (/公司|业务|财报|公告|新闻|行业|基本面|是什么|做什么/.test(question)) return false;
  return /趋势|走势|支撑|压力|短线|中线|K线|均线|风险|买|卖|加仓|减仓|仓位|操作|追|持有|止损|强|弱|涨|跌/.test(question);
}

function toReadableParagraphs(value: string) {
  const sentences = value.match(/[^。！？!?]+[。！？!?]?/g)?.map((item) => item.trim()).filter(Boolean) ?? [value];
  const paragraphs: string[] = [];
  let current = "";

  for (const sentence of sentences) {
    if ((current + sentence).length > 92 && current) {
      paragraphs.push(current);
      current = sentence;
    } else {
      current += sentence;
    }
  }

  if (current) paragraphs.push(current);
  return paragraphs.length ? paragraphs : ["暂无可读分析结果"];
}

function normalizeAnswerText(value: string) {
  const normalized = value.replace(/\r\n/g, "\n").trim();
  const lines = normalized
    .split("\n")
    .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.、)])\s*/, "").trim())
    .map((line) => line.replace(/^(?:趋势|关键位|风险|操作|结论|当前趋势|操作参考|一句话结论)\s*[:：-]\s*/, ""))
    .filter(Boolean);

  if (!lines.length) {
    return value.trim() || "暂无可读分析结果";
  }

  if (lines.length === 1) {
    return lines[0];
  }

  return lines
    .join(" ")
    .replace(/\s+/g, " ")
    .replace(/[。！？!?]\s*([。！？!?])/g, "$1")
    .trim();
}

function formatSource(source: string) {
  if (source.includes("vibe-trading")) return "本地 Vibe-Trading";
  if (source.includes("heuristic")) return "本地规则兜底";
  if (source.includes("mock")) return "前端模拟";
  return source;
}
