// Client-side wrapper around POST /api/gee/stats for the IDT layer.

import { IDT_BRASIL } from "@/config/layers";
import type { DrawnFeature, IdtStats } from "@/types";

interface CategoricalResponse {
  kind: "categorical";
  counts: Record<string, number>;
}

interface ErrorResponse {
  error: string;
}

export async function fetchIdtStats(
  drawn: DrawnFeature,
  signal?: AbortSignal
): Promise<IdtStats> {
  const res = await fetch("/api/gee/stats", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      asset: IDT_BRASIL.asset,
      geometry: drawn.geometry,
    }),
    signal,
  });
  const data = (await res.json()) as CategoricalResponse | ErrorResponse;
  if (!res.ok) {
    const msg = "error" in data ? data.error : `HTTP ${res.status}`;
    throw new Error(msg);
  }
  if (!("counts" in data)) {
    throw new Error("Unexpected stats response shape");
  }

  let total = 0;
  for (const v of Object.values(data.counts)) total += v;
  if (total === 0) {
    throw new Error("Nenhum pixel válido na geometria.");
  }

  const classes = IDT_BRASIL.classes.map((cls) => {
    const count = data.counts[String(cls.value)] ?? 0;
    return {
      value: cls.value,
      label: cls.label,
      color: cls.color,
      count,
      pct: (count / total) * 100,
    };
  });

  return { classes, totalPixels: total };
}

export async function fetchIdtTileUrl(): Promise<string> {
  const res = await fetch("/api/gee/tile", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      asset: IDT_BRASIL.asset,
      visParams: IDT_BRASIL.visParams,
    }),
  });
  const data = (await res.json()) as { tileUrl?: string; error?: string };
  if (!res.ok || !data.tileUrl) {
    throw new Error(data.error ?? `HTTP ${res.status}`);
  }
  return data.tileUrl;
}
