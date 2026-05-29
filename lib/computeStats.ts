// Pure geometry stats via Turf. Synchronous, no backend.

import area from "@turf/area";
import length from "@turf/length";
import centroid from "@turf/centroid";
import bbox from "@turf/bbox";
import booleanIntersects from "@turf/boolean-intersects";
import intersect from "@turf/intersect";
import { featureCollection } from "@turf/helpers";
import type { Feature, Polygon, MultiPolygon } from "geojson";

import type {
  DrawnFeature,
  GeometryStats,
  MunicipioFeature,
  MunicipioOverlay,
  PolygonResults,
} from "@/types";

type PolyFeature = Feature<Polygon | MultiPolygon>;

const M2_PER_HA = 10_000;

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
    areaHa: m2 / M2_PER_HA,
    perimeterKm,
    centroid: c,
    bbox: bb,
    vertexCount,
  };
}

// ─── Overlay with class-5 municipalities ─────────────────────────────────────

/**
 * For each class-5 municipality the drawn polygon touches, computes the real
 * intersection area (geodesic, via @turf/intersect + @turf/area) in hectares,
 * plus its share of the drawn polygon. Sorted by area, largest first.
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

    let interM2 = 0;
    try {
      const clipped = intersect(
        featureCollection([drawn as PolyFeature, m as PolyFeature])
      );
      if (clipped) interM2 = area(clipped);
    } catch {
      interM2 = 0; // touching edges / topology hiccup → treat as no overlap
    }
    if (interM2 <= 0) continue;

    hits.push({
      CD_MUN: m.properties.CD_MUN,
      NM_MUN: m.properties.NM_MUN,
      NM_UF: m.properties.NM_UF,
      areaHa: interM2 / M2_PER_HA,
      pctOfDrawn: (interM2 / drawnArea) * 100,
    });
  }
  return hits.sort((a, b) => b.areaHa - a.areaHa);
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
