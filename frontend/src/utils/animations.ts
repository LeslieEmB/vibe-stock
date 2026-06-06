import gsap from "gsap";
import { Flip } from "gsap/Flip";

gsap.registerPlugin(Flip);
gsap.defaults({ duration: 0.42, ease: "power2.out" });

export function fadeSlideIn(
  target: gsap.TweenTarget,
  options?: {
    x?: number;
    y?: number;
    delay?: number;
    duration?: number;
  }
) {
  const duration = gsap.utils.clamp(0.18, 0.6, options?.duration ?? 0.42);
  return gsap.fromTo(
    target,
    {
      autoAlpha: 0,
      x: options?.x ?? 0,
      y: options?.y ?? 12
    },
    {
      autoAlpha: 1,
      x: 0,
      y: 0,
      duration,
      delay: options?.delay ?? 0,
      ease: "power2.out",
      overwrite: "auto"
    }
  );
}

export function createPageEnterTimeline(root: HTMLElement) {
  const q = gsap.utils.selector(root);
  const tl = gsap.timeline({
    defaults: { duration: 0.42, ease: "power2.out" }
  });

  tl.addLabel("intro", 0)
    .fromTo(q("[data-gsap-topbar]"), { autoAlpha: 0, y: -12 }, { autoAlpha: 1, y: 0 }, "intro")
    .fromTo(q("[data-gsap-watchlist]"), { autoAlpha: 0, x: -18 }, { autoAlpha: 1, x: 0 }, "intro+=0.06")
    .fromTo(q("[data-gsap-chart]"), { autoAlpha: 0, y: 16 }, { autoAlpha: 1, y: 0 }, "intro+=0.1")
    .fromTo(q("[data-gsap-ai]"), { autoAlpha: 0, x: 18 }, { autoAlpha: 1, x: 0 }, "intro+=0.14");

  return tl;
}

export function animateSearchResults(root: HTMLElement | null) {
  if (!root) return;
  const items = gsap.utils.toArray<HTMLElement>("[data-search-result]", root);
  if (!items.length) return;
  gsap.fromTo(
    items,
    { autoAlpha: 0, y: 8 },
    {
      autoAlpha: 1,
      y: 0,
      duration: 0.26,
      stagger: { each: 0.035, from: "start" },
      ease: "power2.out",
      overwrite: "auto"
    }
  );
}

export function captureWatchlistState(selector = ".watch-row") {
  const targets = gsap.utils.toArray<HTMLElement>(selector);
  return targets.length ? Flip.getState(targets) : null;
}

export function playWatchlistFlip(state: ReturnType<typeof Flip.getState> | null) {
  if (!state) return;
  Flip.from(state, {
    duration: 0.24,
    ease: "power2.out",
    absolute: false,
    simple: true,
    scale: false,
    stagger: 0.008,
    prune: true
  });
}

export function animateWatchlistRows(root: HTMLElement | null) {
  if (!root) return;
  const rows = gsap.utils.toArray<HTMLElement>(".watch-row", root);
  gsap.fromTo(
    rows,
    { autoAlpha: 0, y: 6 },
    {
      autoAlpha: 1,
      y: 0,
      duration: 0.28,
      stagger: { amount: 0.12, from: "start" },
      overwrite: "auto"
    }
  );
}

export function animatePanelLoading(root: HTMLElement | null) {
  if (!root) return;
  const targets = gsap.utils.toArray<HTMLElement>("[data-ai-loading]", root);
  gsap.fromTo(targets, { autoAlpha: 0, y: 8 }, { autoAlpha: 1, y: 0, duration: 0.24, stagger: 0.04 });
}

export function revealAnalysisBlocks(root: HTMLElement | null) {
  if (!root) return;
  const blocks = gsap.utils.toArray<HTMLElement>("[data-ai-result-block]", root);
  gsap.fromTo(
    blocks,
    { autoAlpha: 0, y: 10 },
    {
      autoAlpha: 1,
      y: 0,
      duration: 0.32,
      stagger: { each: 0.045, from: "start" },
      ease: "power2.out",
      overwrite: "auto"
    }
  );
}

export function pulseTarget(target: gsap.TweenTarget) {
  return gsap.fromTo(
    target,
    { scale: 0.985 },
    { scale: 1, duration: 0.28, ease: "power2.out", overwrite: "auto" }
  );
}
