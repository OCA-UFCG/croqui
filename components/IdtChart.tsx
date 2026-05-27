"use client";

import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
  LabelList,
} from "recharts";
import { theme } from "@/config/theme";
import type { IdtStats } from "@/types";

interface IdtChartProps {
  idt: IdtStats;
}

export function IdtChart({ idt }: IdtChartProps) {
  // Sort classes by value (6=Conservado first, 1=Nível 5 last) — keeps the
  // gradient visually consistent with the legend.
  const data = [...idt.classes].sort((a, b) => b.value - a.value);

  return (
    <div style={{ width: "100%", height: data.length * 26 + 12 }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 2, right: 36, bottom: 2, left: 4 }}
        >
          <XAxis type="number" hide domain={[0, 100]} />
          <YAxis
            type="category"
            dataKey="label"
            tick={{
              fontSize: 11,
              fill: theme.colors.text,
              fontFamily: theme.font.ui,
            }}
            axisLine={false}
            tickLine={false}
            width={86}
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
            formatter={(v, _name, item) => {
              const d = item?.payload as
                | { count?: number; pct?: number }
                | undefined;
              const pct = typeof v === "number" ? v.toFixed(1) : String(v);
              return [`${pct}% (${d?.count ?? 0} px)`, "Proporção"];
            }}
          />
          <Bar dataKey="pct" radius={[2, 2, 2, 2]}>
            {data.map((d) => (
              <Cell key={d.value} fill={d.color} />
            ))}
            <LabelList
              dataKey="pct"
              position="right"
              formatter={(v) =>
                typeof v === "number" ? `${v.toFixed(1)}%` : String(v)
              }
              style={{
                fontSize: 10,
                fill: theme.colors.textMuted,
                fontFamily: theme.font.mono,
              }}
            />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
