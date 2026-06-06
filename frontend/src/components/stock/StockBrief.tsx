import { ChevronDown, Lightbulb, Target } from "lucide-react";
import { useState } from "react";
import type { Candle, Period, Quote } from "../../types/stock";
import type { MarketSession } from "../../utils/marketSession";
import { buildMarketBrief } from "../../utils/stockSignals";

interface StockBriefProps {
  quote: Quote | null;
  candles: Candle[];
  period: Period;
  session: MarketSession;
}

export function StockBrief({ quote, candles, period, session }: StockBriefProps) {
  const [expanded, setExpanded] = useState(false);
  const brief = buildMarketBrief(quote, candles, period, session);

  return (
    <section className={`stock-brief ${brief.tone} ${expanded ? "expanded" : "collapsed"}`} aria-label="盘面简报">
      <div className="brief-head">
        <span className="brief-icon">
          <Lightbulb size={14} />
        </span>
        <div>
          <strong>{brief.title}</strong>
          <small>{quote ? `${quote.symbol} · ${session.label}` : "等待行情"}</small>
        </div>
      </div>
      <p>{brief.sentence}</p>
      {expanded ? (
        <div className="brief-points">
          {brief.points.map((point) => (
            <span key={point}>
              <Target size={11} />
              {point}
            </span>
          ))}
        </div>
      ) : null}
      <button className="brief-toggle" type="button" onClick={() => setExpanded((value) => !value)} aria-expanded={expanded}>
        <ChevronDown size={14} />
        <span>{expanded ? "收起" : "展开"}</span>
      </button>
    </section>
  );
}
