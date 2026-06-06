import { useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import type { Quote } from "../../types/stock";
import { searchStocks } from "../../services/api";
import { changeClass, formatMarketLabel, formatPercent, formatPrice } from "../../utils/format";
import { animateSearchResults } from "../../utils/animations";

interface StockSearchProps {
  onSelectSymbol: (symbol: string) => void;
}

export function StockSearch({ onSelectSymbol }: StockSearchProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Quote[]>([]);
  const [resultsQuery, setResultsQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [submitHint, setSubmitHint] = useState<string | null>(null);
  const resultsRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const text = query.trim();
    setSubmitHint(null);
    if (!text) {
      setResults([]);
      setResultsQuery("");
      setLoading(false);
      return undefined;
    }
    const controller = new AbortController();
    let active = true;
    const timer = window.setTimeout(() => {
      setLoading(true);
      searchStocks(text, controller.signal)
        .then((items) => {
          if (!active) return;
          setResults(items);
          setResultsQuery(text);
          setSubmitHint((current) => (current === "正在搜索，稍等一下再确认" ? (items.length ? null : "没有找到匹配股票") : null));
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 80);
    return () => {
      active = false;
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [query, open]);

  useEffect(() => {
    animateSearchResults(resultsRef.current);
  }, [results]);

  useEffect(() => {
    function handleGlobalSearchShortcut(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const isEditing = target?.closest("input, textarea, [contenteditable='true']");
      if (isEditing || event.key !== "/") return;
      event.preventDefault();
      inputRef.current?.focus();
      inputRef.current?.select();
      setOpen(true);
    }

    window.addEventListener("keydown", handleGlobalSearchShortcut);
    return () => window.removeEventListener("keydown", handleGlobalSearchShortcut);
  }, []);

  function pickSymbol(symbol: string) {
    onSelectSymbol(symbol);
    setQuery("");
    setResults([]);
    setResultsQuery("");
    setOpen(false);
    inputRef.current?.blur();
  }

  function handleEnter() {
    const text = query.trim();
    const first = resultsQuery === text ? results[0]?.symbol : null;
    if (first && !loading) {
      pickSymbol(first);
      return;
    }
    setOpen(true);
    setSubmitHint(loading ? "正在搜索，稍等一下再确认" : "没有找到匹配股票");
  }

  return (
    <div className="stock-search">
      <Search className="search-icon" size={17} />
      <input
        ref={inputRef}
        value={query}
        placeholder="搜索代码 / 名称"
        onChange={(event) => {
          setQuery(event.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => window.setTimeout(() => setOpen(false), 120)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            handleEnter();
          }
        }}
      />
      {open && (
        <div className="search-popover" ref={resultsRef}>
          {!query.trim() ? (
            <div className="search-state">输入代码 / 中文名 / 英文名</div>
          ) : submitHint ? (
            <div className="search-state warn">{submitHint}</div>
          ) : loading ? (
            <div className="search-state">搜索中</div>
          ) : results.length ? (
            results.map((quote) => (
              <button data-search-result className="search-result" key={quote.symbol} type="button" onMouseDown={() => pickSymbol(quote.symbol)}>
                <span>
                  <strong>{quote.name}</strong>
                  <small>{quote.symbol} · {formatMarketLabel(quote)}</small>
                </span>
                <span className="search-price">{formatPrice(quote.price)}</span>
                <span className={changeClass(quote.changePercent)}>{formatPercent(quote.changePercent)}</span>
              </button>
            ))
          ) : (
            <div className="search-state">无匹配</div>
          )}
        </div>
      )}
    </div>
  );
}
