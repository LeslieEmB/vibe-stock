import { create } from "zustand";
import type { Period } from "../types/stock";

type ThemeMode = "light" | "dark";

interface StockState {
  selectedSymbol: string;
  period: Period;
  theme: ThemeMode;
  setSelectedSymbol: (symbol: string) => void;
  setPeriod: (period: Period) => void;
  toggleTheme: () => void;
}

const storedTheme = (() => {
  if (typeof window === "undefined") return "light";
  return (window.localStorage.getItem("vibestock-theme") as ThemeMode | null) ?? "light";
})();

export const useStockStore = create<StockState>((set) => ({
  selectedSymbol: "600637",
  period: "1d",
  theme: storedTheme,
  setSelectedSymbol: (selectedSymbol) => set({ selectedSymbol }),
  setPeriod: (period) => set({ period }),
  toggleTheme: () =>
    set((state) => {
      const next = state.theme === "dark" ? "light" : "dark";
      window.localStorage.setItem("vibestock-theme", next);
      return { theme: next };
    })
}));
