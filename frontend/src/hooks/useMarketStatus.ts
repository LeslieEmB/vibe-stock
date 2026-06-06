import { useEffect, useState } from "react";
import { fetchMarketStatus } from "../services/api";
import type { MarketStatus } from "../types/stock";

export function useMarketStatus(refreshKey: string) {
  const [status, setStatus] = useState<MarketStatus | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchMarketStatus().then((nextStatus) => {
      if (!cancelled) setStatus(nextStatus);
    });
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  return status;
}
