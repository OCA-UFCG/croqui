"use client";

import { theme } from "@/config/theme";
import { useStore } from "@/lib/store";
import { OverlayChart } from "./OverlayChart";
import { IdtChart } from "./IdtChart";
import { IDT_CAATINGA } from "@/config/layers";

const fmt = new Intl.NumberFormat("pt-BR", {
  maximumFractionDigits: 2,
  minimumFractionDigits: 2,
});
const fmt0 = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const fmtCoord = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 5,
  maximumFractionDigits: 5,
});

/** Hectares with sensible precision: integers when large, decimals when tiny. */
function formatHa(ha: number): string {
  if (ha >= 100) return `${fmt0.format(Math.round(ha))} ha`;
  if (ha >= 1) return `${ha.toFixed(1)} ha`;
  return `${ha.toFixed(2)} ha`;
}

export function StatsPanel() {
  const drawnFeature = useStore((s) => s.drawnFeature);
  const results = useStore((s) => s.results);
  const loading = useStore((s) => s.resultsLoading);

  if (!drawnFeature) {
    return (
      <aside
        style={{
          width: 320,
          flexShrink: 0,
          background: theme.colors.panel,
          borderLeft: `1px solid ${theme.colors.border}`,
          padding: "20px 18px",
          fontFamily: theme.font.ui,
          color: theme.colors.textMuted,
          fontSize: 13,
          overflowY: "auto",
        }}
      >
        <div style={{ marginTop: 32, textAlign: "center" }}>
          <p style={{ margin: 0, lineHeight: 1.5 }}>
            Desenhe um polígono no mapa para ver área, perímetro, centroide e
            municípios cruzados (classe 5).
          </p>
        </div>
      </aside>
    );
  }

  return (
    <aside
      id="croqui-stats-region"
      style={{
        width: 360,
        flexShrink: 0,
        background: theme.colors.panel,
        borderLeft: `1px solid ${theme.colors.border}`,
        padding: "18px 18px 24px",
        fontFamily: theme.font.ui,
        color: theme.colors.text,
        overflowY: "auto",
      }}
    >
      <h2
        style={{
          margin: "0 0 14px",
          fontSize: 14,
          fontWeight: 600,
          color: theme.colors.sageDark,
          textTransform: "uppercase",
          letterSpacing: 0.6,
        }}
      >
        Resultados
      </h2>

      {loading || !results ? (
        <SkeletonStats />
      ) : (
        <>
          <Section title="Geometria">
            <Row label="Área" value={formatHa(results.geometry.areaHa)} />
            <Row
              label="Perímetro"
              value={`${fmt.format(results.geometry.perimeterKm)} km`}
            />
            <Row
              label="Vértices"
              value={fmt0.format(results.geometry.vertexCount)}
            />
            <Row
              label="Centroide"
              value={`${fmtCoord.format(results.geometry.centroid[1])} S, ${fmtCoord.format(results.geometry.centroid[0])} W`}
              mono
            />
          </Section>

          <Section title={`Municípios cruzados (${results.overlay.length})`}>
            {results.overlay.length === 0 ? (
              <p
                style={{
                  fontSize: 12,
                  color: theme.colors.textMuted,
                  margin: 0,
                  fontStyle: "italic",
                }}
              >
                Polígono não intersecta nenhum município classe 5.
              </p>
            ) : (
              <ul
                style={{
                  listStyle: "none",
                  margin: 0,
                  padding: 0,
                  fontSize: 12,
                }}
              >
                {results.overlay.slice(0, 12).map((m) => (
                  <li
                    key={m.CD_MUN}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "baseline",
                      gap: 8,
                      padding: "5px 0",
                      borderBottom: `1px dashed ${theme.colors.border}`,
                    }}
                  >
                    <span style={{ minWidth: 0, flex: 1 }}>
                      <span style={{ fontWeight: 500 }}>{m.NM_MUN}</span>
                      <span style={{ color: theme.colors.textMuted }}> — {m.NM_UF}</span>
                    </span>
                    <span
                      style={{
                        color: theme.colors.textMuted,
                        fontFamily: theme.font.mono,
                        whiteSpace: "nowrap",
                        fontSize: 11,
                      }}
                    >
                      {formatHa(m.areaHa)} · {m.pctOfDrawn.toFixed(0)}%
                    </span>
                  </li>
                ))}
                {results.overlay.length > 12 && (
                  <li
                    style={{
                      padding: "5px 0",
                      color: theme.colors.textMuted,
                      fontSize: 11,
                      fontStyle: "italic",
                    }}
                  >
                    +{results.overlay.length - 12} outros…
                  </li>
                )}
                {(() => {
                  // Share of the drawn polygon NOT inside any priority (C5) municipality.
                  const sumHa = results.overlay.reduce((s, m) => s + m.areaHa, 0);
                  const outroHa = Math.max(0, results.geometry.areaHa - sumHa);
                  const outroPct =
                    results.geometry.areaHa > 0
                      ? (outroHa / results.geometry.areaHa) * 100
                      : 0;
                  if (outroPct < 0.5) return null;
                  return (
                    <li
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "baseline",
                        gap: 8,
                        padding: "5px 0",
                        marginTop: 2,
                        borderTop: `1px solid ${theme.colors.border}`,
                      }}
                    >
                      <span
                        style={{
                          minWidth: 0,
                          flex: 1,
                          color: theme.colors.textMuted,
                          fontStyle: "italic",
                        }}
                      >
                        Outro (não prioritário)
                      </span>
                      <span
                        style={{
                          color: theme.colors.textMuted,
                          fontFamily: theme.font.mono,
                          whiteSpace: "nowrap",
                          fontSize: 11,
                        }}
                      >
                        {formatHa(outroHa)} · {outroPct.toFixed(0)}%
                      </span>
                    </li>
                  );
                })()}
              </ul>
            )}
          </Section>

          {results.overlay.length > 0 && (
            <Section title="Distribuição por UF">
              <OverlayChart overlay={results.overlay} />
            </Section>
          )}

          <Section title={IDT_CAATINGA.shortName}>
            {results.idtLoading && (
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {[100, 80, 70, 60, 50, 30].map((w, i) => (
                  <div key={i} className="skeleton" style={{ height: 14, width: `${w}%` }} />
                ))}
                <p
                  style={{
                    marginTop: 6,
                    fontSize: 11,
                    color: theme.colors.textMuted,
                    fontStyle: "italic",
                  }}
                >
                  Calculando IDT…
                </p>
              </div>
            )}
            {!results.idtLoading && results.idtError && (
              <p
                style={{
                  margin: 0,
                  fontSize: 12,
                  color: theme.colors.danger,
                }}
              >
                Erro ao calcular IDT: {results.idtError}
              </p>
            )}
            {!results.idtLoading && results.idt && (
              <IdtChart idt={results.idt} />
            )}
          </Section>
        </>
      )}
    </aside>
  );
}

// ─── Sub-components ──────────────────────────────────────────────────────────

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section style={{ marginBottom: 18 }}>
      <h3
        style={{
          margin: "0 0 8px",
          fontSize: 11,
          fontWeight: 600,
          color: theme.colors.textMuted,
          textTransform: "uppercase",
          letterSpacing: 0.6,
        }}
      >
        {title}
      </h3>
      {children}
    </section>
  );
}

function Row({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "baseline",
        padding: "5px 0",
        borderBottom: `1px solid ${theme.colors.border}`,
        fontSize: 13,
      }}
    >
      <span style={{ color: theme.colors.textMuted }}>{label}</span>
      <span
        style={{
          fontWeight: 500,
          fontFamily: mono ? theme.font.mono : theme.font.ui,
          fontSize: mono ? 11 : 13,
        }}
      >
        {value}
      </span>
    </div>
  );
}

function SkeletonStats() {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {[120, 80, 60, 100, 90, 70].map((w, i) => (
        <div key={i} className="skeleton" style={{ height: 14, width: `${w}%` }} />
      ))}
    </div>
  );
}
