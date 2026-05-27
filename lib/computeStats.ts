// Pure geometry stats via Turf. Synchronous, no backend.

import area from "@turf/area";
import length from "@turf/length";
import centroid from "@turf/centroid";
import bbox from "@turf/bbox";
import booleanIntersects from "@turf/boolean-intersects";
import { polygon as turfPolygon } from "@turf/helpers";

import type {
  DrawnFeature,
  GeometryStats,
  MunicipioFeature,
  MunicipioOverlay,
  PolygonResults,
} from "@/types";

// ─── Geometry ─────────────────────────────────────────────────────────────────

export function computeGeometryStats(feature: DrawnFeature): GeometryStats {
  const m2 = area(feature);
  const ring = feature.geometry.coordinates[0];
  // Perimeter = length of the outer ring as a closed line. Build a LineString.
  const perimeterKm = length(
    { type: "Feature", geometry: { type: "LineString", coordinates: ring }, properties: {} },
    { units: "kilometers" }
  );
  const c = centroid(feature).geometry.coordinates as [number, number];
  const bb = bbox(feature) as [number, number, number, number];
  const vertexCount = Math.max(0, ring.length - 1); // closing point repeats first

  return {
    areaKm2: m2 / 1_000_000,
    perimeterKm,
    centroid: c,
    bbox: bb,
    vertexCount,
  };
}

// ─── Overlay with class-5 municipalities ─────────────────────────────────────

/** Picks municipalities that the drawn polygon intersects, with a rough area share.
 *  Note: "pctOfDrawn" is the share of the drawn polygon that *intersects*
 *  the municipality bounding-box-wise — exact intersection-area would require
 *  turf/intersect which is heavy. For a croqui hint, this is good enough.
 */
export function computeOverlay(
  drawn: DrawnFeature,
  municipios: MunicipioFeature[]
): MunicipioOverlay[] {
  const drawnArea = area(drawn);
  if (drawnArea <= 0) return [];

  const hits: MunicipioOverlay[] = [];
  for (const m of municipios) {
    if (!booleanIntersects(drawn, m)) continue;

    // Cheap proxy: intersect bbox-clipped polygon vs drawn area.
    // For a real share, would need turf/intersect.
    const munBox = bbox(m) as [number, number, number, number];
    const clip = bboxClipPolygon(drawn, munBox);
    const inter = clip ? area(clip) : 0;
    const pct = (inter / drawnArea) * 100;

    hits.push({
      CD_MUN: m.properties.CD_MUN,
      NM_MUN: m.properties.NM_MUN,
      NM_UF: m.properties.NM_UF,
      pctOfDrawn: pct,
    });
  }
  return hits.sort((a, b) => b.pctOfDrawn - a.pctOfDrawn);
}

/** Clip a polygon's outer ring to a bbox by rejecting points outside.
 *  Returns null if the result has < 3 points. Cheap; not topologically robust.
 */
function bboxClipPolygon(
  drawn: DrawnFeature,
  box: [number, number, number, number]
): ReturnType<typeof turfPolygon> | null {
  const [minX, minY, maxX, maxY] = box;
  const ring = drawn.geometry.coordinates[0];
  const inside = ring.filter(
    ([x, y]) => x >= minX && x <= maxX && y >= minY && y <= maxY
  );
  if (inside.length < 3) return null;
  // Close the ring
  const closed = [...inside, inside[0]];
  try {
    return turfPolygon([closed]);
  } catch {
    return null;
  }
}

// ─── Composite ───────────────────────────────────────────────────────────────

export function computePolygonResults(
  drawn: DrawnFeature,
  municipios: MunicipioFeature[]
): PolygonResults {
  return {
    geometry: computeGeometryStats(drawn),
    overlay: computeOverlay(drawn, municipios),
    idt: null,
    idtError: null,
    idtLoading: false,
  };
}
