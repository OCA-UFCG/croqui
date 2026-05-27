// Zonal stats for an already-categorical GEE Image (IDT Brasil 2021).
// No Jenks classification — the raster integer values 1..6 ARE the classes.

import { NextResponse } from "next/server";
import { initGee, getEe } from "@/lib/geeAuth";
import { buildEeImage, type GeeAssetConfig } from "@/lib/geeImage";
import { evaluate } from "@/lib/geeEvaluate";
import { isValidAsset } from "@/lib/geeValidation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface ReqBody {
  asset: GeeAssetConfig;
  geometry: { type: "Polygon" | "MultiPolygon"; coordinates: unknown };
}

function isValidGeometry(g: unknown): g is ReqBody["geometry"] {
  if (!g || typeof g !== "object") return false;
  const t = (g as { type?: string }).type;
  return t === "Polygon" || t === "MultiPolygon";
}

export async function POST(req: Request) {
  let body: ReqBody;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!isValidAsset(body.asset)) {
    return NextResponse.json({ error: "asset is required" }, { status: 400 });
  }
  if (!isValidGeometry(body.geometry)) {
    return NextResponse.json(
      { error: "geometry must be a Polygon or MultiPolygon" },
      { status: 400 }
    );
  }

  try {
    await initGee();
  } catch (err) {
    return NextResponse.json(
      { error: `Earth Engine auth failed: ${(err as Error).message}` },
      { status: 500 }
    );
  }

  const ee = getEe();
  const { asset, geometry } = body;

  try {
    const image = buildEeImage(ee, asset);
    const region = ee.Geometry(geometry);
    const scale = asset.scale ?? 500;

    let bandName = asset.band;
    if (!bandName) {
      const bands = await evaluate<string[]>(image.bandNames());
      bandName = bands?.[0];
    }
    if (!bandName) {
      return NextResponse.json(
        { error: "Could not determine band name" },
        { status: 500 }
      );
    }

    const histogram = image.reduceRegion({
      reducer: ee.Reducer.frequencyHistogram(),
      geometry: region,
      scale,
      maxPixels: 1e9,
      bestEffort: true,
    });

    const raw = await evaluate<Record<string, Record<string, number> | null>>(histogram);
    const firstBand = Object.values(raw).find((v) => v && typeof v === "object") ?? {};

    const counts: Record<string, number> = {};
    for (const [k, v] of Object.entries(firstBand)) {
      const intKey = String(Math.trunc(Number(k)));
      counts[intKey] = (counts[intKey] ?? 0) + (v as number);
    }

    if (Object.keys(counts).length === 0) {
      return NextResponse.json(
        { error: "No valid pixels in the given geometry" },
        { status: 422 }
      );
    }

    return NextResponse.json({ kind: "categorical", counts });
  } catch (err) {
    const msg = (err as Error).message ?? String(err);
    console.error("[/api/gee/stats] error:", msg);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
