"use client";

import { theme } from "@/config/theme";
import type { IdtStats } from "@/types";

interface IdtChartProps {
  idt: IdtStats;
}

const fmtHaFull = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const fmtHaCompact = new Intl.NumberFormat("pt-BR", {
  notation: "compact",
  maximumFractionDigits: 1,
});

/** Short hectare label: "211 mil ha", "1,2 mi ha", "84 ha". */
function haCompact(ha: number): string {
  if (ha >= 1000) return `${fmtHaCompact.format(ha)} ha`;
  return `${fmtHaFull.format(Math.round(ha))} ha`;
}

/**
 * Lightweight HTML horizontal-bar list (no chart lib). Each row pairs a class
 * label with a proportional bar and a "% · ha" value that never wraps — which
 * the Recharts label approach couldn't guarantee for long bars.
 */
export function IdtChart({ idt }: IdtChartProps) {
  // Sort by class value: 6 = Conservado first … 1 = Nível 5 last.
  const data = [...idt.classes].sort((a, b) => b.value - a.value);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {data.map((c) => (
        <div
          key={c.value}
          style={{ display: "flex", alignItems: "center", gap: 8 }}
          title={`${c.label}: ${c.pct.toFixed(1)}% · ${fmtHaFull.format(Math.round(c.areaHa))} ha`}
        >
          <span
            style={{
              width: 74,
              flexShrink: 0,
              fontSize: 11,
              color: theme.colors.text,
              textAlign: "right",
            }}
          >
            {c.label}
          </span>
          <div
            style={{
              flex: 1,
              height: 12,
              background: theme.colors.panelMuted,
              borderRadius: 2,
              overflow: "hidden",
            }}
          >
            <div
              style={{
                width: `${Math.max(c.pct, c.pct > 0 ? 1.5 : 0)}%`,
                height: "100%",
                background: c.color,
                borderRadius: 2,
                transition: "width 200ms ease-out",
              }}
            />
          </div>
          <span
            style={{
              flexShrink: 0,
              minWidth: 96,
              textAlign: "right",
              fontSize: 10,
              color: theme.colors.textMuted,
              fontFamily: theme.font.mono,
              whiteSpace: "nowrap",
            }}
          >
            {c.areaHa < 1
              ? `${c.pct.toFixed(1)}%`
              : `${c.pct.toFixed(1)}% · ${haCompact(c.areaHa)}`}
          </span>
        </div>
      ))}
    </div>
  );
}
