"use client";

import { useEffect, useRef, useState } from "react";
import type { MunicipiosCollection } from "@/types";
import { MUNICIPIOS_C5_URL } from "@/config/map";
import { theme } from "@/config/theme";
import { Header } from "./Header";
import { MapView } from "./MapView";
import { StatsPanel } from "./StatsPanel";
import { useStore } from "@/lib/store";
import { computePolygonResults } from "@/lib/computeStats";
import { fetchIdtStats } from "@/lib/fetchIdtStats";

export default function App() {
  const [municipios, setMunicipios] = useState<MunicipiosCollection | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const drawnFeature = useStore((s) => s.drawnFeature);
  const setResults = useStore((s) => s.setResults);
  const updateResults = useStore((s) => s.updateResults);
  const setResultsLoading = useStore((s) => s.setResultsLoading);
  const lastDrawnKey = useRef<string>("");
  const idtAbortRef = useRef<AbortController | null>(null);

  // ─── Load municipios GeoJSON once ────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;
    fetch(MUNICIPIOS_C5_URL)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((data: MunicipiosCollection) => {
        if (!cancelled) setMunicipios(data);
      })
      .catch((err) => {
        if (!cancelled) setFetchError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // ─── Recompute stats when polygon changes ────────────────────────────────
  useEffect(() => {
    if (!drawnFeature) {
      setResults(null);
      idtAbortRef.current?.abort();
      return;
    }
    if (!municipios) return;

    const key = JSON.stringify(drawnFeature.geometry.coordinates);
    if (key === lastDrawnKey.current) return;
    lastDrawnKey.current = key;

    setResultsLoading(true);

    // Synchronous part (geometry + overlay) is cheap.
    const baseResults = computePolygonResults(drawnFeature, municipios.features);
    baseResults.idtLoading = true;
    setResults(baseResults);
    setResultsLoading(false);

    // Async IDT stats (GEE call).
    idtAbortRef.current?.abort();
    const controller = new AbortController();
    idtAbortRef.current = controller;

    fetchIdtStats(drawnFeature, controller.signal)
      .then((idt) => {
        if (controller.signal.aborted) return;
        updateResults({ idt, idtLoading: false, idtError: null });
      })
      .catch((err: Error) => {
        if (controller.signal.aborted || err.name === "AbortError") return;
        updateResults({
          idt: null,
          idtLoading: false,
          idtError: err.message,
        });
      });
  }, [drawnFeature, municipios, setResults, updateResults, setResultsLoading]);

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100vh",
        background: theme.colors.bg,
      }}
    >
      <Header />

      <main style={{ flex: 1, display: "flex", overflow: "hidden", minHeight: 0 }}>
        <div
          id="croqui-map-region"
          style={{ flex: 1, position: "relative", minWidth: 0 }}
        >
          {fetchError ? (
            <div
              style={{
                position: "absolute",
                inset: 0,
                display: "grid",
                placeItems: "center",
                color: theme.colors.danger,
                background: theme.colors.bg,
                padding: 24,
                textAlign: "center",
              }}
            >
              Erro ao carregar municípios: {fetchError}
            </div>
          ) : (
            <MapView municipios={municipios} />
          )}
        </div>
        <StatsPanel />
      </main>
    </div>
  );
}
