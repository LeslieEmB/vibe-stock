import { RefObject, useEffect } from "react";
import gsap from "gsap";
import { createPageEnterTimeline } from "../utils/animations";

export function usePageEnterAnimation(rootRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const q = gsap.utils.selector(root);
    const mm = gsap.matchMedia();
    mm.add(
      {
        reduceMotion: "(prefers-reduced-motion: reduce)"
      },
      (context) => {
        const reduceMotion = context.conditions?.reduceMotion;
        const sections = q("[data-gsap-topbar], [data-gsap-watchlist], [data-gsap-chart], [data-gsap-ai]");
        if (reduceMotion) {
          gsap.set(sections, { autoAlpha: 1, x: 0, y: 0 });
          return undefined;
        }
        const tl = createPageEnterTimeline(root);
        return () => tl.kill();
      }
    );

    return () => mm.revert();
  }, [rootRef]);
}
