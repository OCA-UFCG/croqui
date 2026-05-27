"use client";

import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from "recharts";
import { theme } from "@/config/theme";
import type { MunicipioOverlay } from "@/types";

interface OverlayChartProps {
  overlay: MunicipioOverlay[];
}

// Distinct (but on-brand) colors for UFs hit by the polygon.
const UF_COLORS: Record<string, string> = {
  Bahia: "#7d8c5e",
  "Paraíba": "#a8b393",
  "Rio Grande do Norte": "#c4a880",
  "Ceará": "#a08560",
  "Piauí": "#5a6843",
  Pernambuco: "#e0cba8",
  Alagoas: "#3d6b7d",
  Sergipe: "#b04a3a",
  "Minas Gerais": "#6b6b62",
};

export function OverlayChart({ overlay }: OverlayChartProps) {
  // Aggregate the (already-approximate) pctOfDrawn by UF
  const byUf = new Map<string, number>();
  for (const m of overlay) {
    byUf.set(m.NM_UF, (byUf.get(m.NM_UF) ?? 0) + m.pctOfDrawn);
  }
  const data = Array.from(byUf, ([uf, pct]) => ({ uf, pct }))
    .sort((a, b) => b.pct - a.pct);

  return (
    <div style={{ width: "100%", height: Math.max(120, data.length * 22 + 16) }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 4, right: 8, bottom: 4, left: 4 }}
        >
          <XAxis
            type="number"
            hide
            domain={[0, "dataMax"]}
          />
          <YAxis
            type="category"
            dataKey="uf"
            tick={{ fontSize: 11, fill: theme.colors.textMuted, fontFamily: theme.font.ui }}
            axisLine={false}
            tickLine={false}
            width={92}
          />
          <Tooltip
            cursor={{ fill: theme.colors.panelMuted }}
            contentStyle={{
              fontSize: 11,
              fontFamily: theme.font.ui,
              padding: "4px 8px",
              border: `1px solid ${theme.colors.border}`,
              borderRadius: 6,
            }}
            formatter={(v) => [`~${Number(v).toFixed(0)}%`, "Sobreposição"]}
          />
          <Bar dataKey="pct" radius={[2, 2, 2, 2]}>
            {data.map((d) => (
              <Cell key={d.uf} fill={UF_COLORS[d.uf] ?? theme.colors.sand} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
