import type { Quote } from "../../types/stock";
import { formatLargeNumber, formatPrice } from "../../utils/format";

interface QuoteStripProps {
  quote: Quote | null;
}

export function QuoteStrip({ quote }: QuoteStripProps) {
  const metrics = [
    ["开盘", formatPrice(quote?.open)],
    ["最高", formatPrice(quote?.high)],
    ["最低", formatPrice(quote?.low)],
    ["昨收", formatPrice(quote?.previousClose)],
    ["成交量", formatLargeNumber(quote?.volume)],
    ["成交额", formatLargeNumber(quote?.amount)]
  ];

  return (
    <div className="quote-strip">
      {metrics.map(([label, value]) => (
        <div className="quote-metric" key={label}>
          <span>{label}</span>
          <strong>{value}</strong>
        </div>
      ))}
    </div>
  );
}
