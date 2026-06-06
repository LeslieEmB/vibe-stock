import type { ReactNode } from "react";

interface AppShellProps {
  topBar: ReactNode;
  watchlist: ReactNode;
  main: ReactNode;
  ai: ReactNode;
}

export function AppShell({ topBar, watchlist, main, ai }: AppShellProps) {
  return (
    <div className="app-shell">
      <header className="topbar-shell" data-gsap-topbar>
        <div className="topbar-core">{topBar}</div>
      </header>
      <main className="workspace-grid">
        <aside className="watchlist-shell gsap-layer" data-gsap-watchlist>
          <div className="panel-core watchlist-core">{watchlist}</div>
        </aside>
        <section className="chart-shell gsap-layer" data-gsap-chart>
          <div className="panel-core chart-core">{main}</div>
        </section>
        <aside className="ai-shell gsap-layer" data-gsap-ai>
          <div className="panel-core ai-core">{ai}</div>
        </aside>
      </main>
    </div>
  );
}
