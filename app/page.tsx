// Entry point. The app is fully client-side (MapLibre needs `window`), so we
// dynamically import with SSR disabled to avoid hydration mismatches.

"use client";

import dynamic from "next/dynamic";

const App = dynamic(() => import("@/components/App"), {
  ssr: false,
  loading: () => (
    <div
      style={{
        position: "fixed",
        inset: 0,
        display: "grid",
        placeItems: "center",
        background: "#fafaf7",
        color: "#6b6b62",
        fontFamily: "DM Sans, system-ui, sans-serif",
        fontSize: 14,
      }}
    >
      Carregando mapa…
    </div>
  ),
});

export default function HomePage() {
  return <App />;
}
