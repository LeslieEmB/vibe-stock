export type MarketPhase = "preopen" | "auction" | "trading" | "lunch" | "closed" | "unknown";

export interface MarketSession {
  phase: MarketPhase;
  label: string;
  isTrading: boolean;
  isAShare: boolean;
}

export function getMarketSession(symbol?: string, now = Date.now()): MarketSession {
  const isAShare = isAShareSymbol(symbol);
  if (!isAShare) {
    return {
      phase: "unknown",
      label: "跨市场",
      isTrading: true,
      isAShare: false
    };
  }

  const date = new Date(now);
  const day = date.getDay();
  if (day === 0 || day === 6) {
    return { phase: "closed", label: "休市", isTrading: false, isAShare };
  }

  const minutes = date.getHours() * 60 + date.getMinutes();
  if (minutes >= 9 * 60 + 15 && minutes < 9 * 60 + 30) {
    return { phase: "auction", label: "集合竞价", isTrading: true, isAShare };
  }
  if ((minutes >= 9 * 60 + 30 && minutes < 11 * 60 + 30) || (minutes >= 13 * 60 && minutes < 15 * 60)) {
    return { phase: "trading", label: "盘中", isTrading: true, isAShare };
  }
  if (minutes >= 11 * 60 + 30 && minutes < 13 * 60) {
    return { phase: "lunch", label: "午间休市", isTrading: false, isAShare };
  }
  if (minutes < 9 * 60 + 15) {
    return { phase: "preopen", label: "盘前", isTrading: false, isAShare };
  }
  return { phase: "closed", label: "已收盘", isTrading: false, isAShare };
}

export function refreshIntervalForSession(session: MarketSession) {
  if (!session.isAShare) return 6000;
  if (session.phase === "trading" || session.phase === "auction") return 3000;
  if (session.phase === "lunch" || session.phase === "preopen") return 9000;
  return 15000;
}

function isAShareSymbol(symbol?: string) {
  return Boolean(symbol && /^\d{6}$/.test(symbol.trim()));
}
