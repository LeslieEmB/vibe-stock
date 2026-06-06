import { RefObject, useEffect } from "react";
import { animatePanelLoading, revealAnalysisBlocks } from "../utils/animations";

export function usePanelAnimation(rootRef: RefObject<HTMLElement | null>, state: "idle" | "loading" | "result" | "error") {
  useEffect(() => {
    if (state === "loading") {
      animatePanelLoading(rootRef.current);
    }
    if (state === "result") {
      revealAnalysisBlocks(rootRef.current);
    }
  }, [rootRef, state]);
}
