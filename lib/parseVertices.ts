// Parse user-supplied vertices into a polygon Feature for the drawing tools.
//
// Two input shapes are supported, auto-detected:
//   • GeoJSON (text starting with "{"/"["): first Polygon/MultiPolygon ring,
//     or a list of Point features / a LineString — coordinates are [lon, lat].
//   • Plain text / CSV: one vertex per line as "lat, lon" (decimal degrees),
//     tolerant of comma / semicolon / whitespace separators and a header line.
//
// Output is always a closed GeoJSON Polygon Feature with [lon, lat] rings.

import type { DrawnFeature } from "@/types";

type LonLat = [number, number];

function isFiniteNum(n: unknown): n is number {
  return typeof n === "number" && Number.isFinite(n);
}

function validLonLat([lon, lat]: LonLat): boolean {
  return lon >= -180 && lon <= 180 && lat >= -90 && lat <= 90;
}

// ─── Plain text / CSV ("lat, lon" per line) ───────────────────────────────────
function parseLatLonText(text: string): LonLat[] {
  const out: LonLat[] = [];
  const lines = text.split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    // Split on comma, semicolon, tab or whitespace; pull the first two numbers.
    const nums = line
      .split(/[,;\t\s]+/)
      .map((t) => Number(t.replace(",", ".")))
      .filter(isFiniteNum);
    if (nums.length < 2) continue; // header or junk line → skip
    const [lat, lon] = nums; // user format is lat, lon
    const pt: LonLat = [lon, lat];
    if (validLonLat(pt)) out.push(pt);
  }
  return out;
}

// ─── GeoJSON ──────────────────────────────────────────────────────────────────
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function ringFromGeoJson(obj: any): LonLat[] {
  // FeatureCollection → look for a polygon, else points, else a line.
  if (obj?.type === "FeatureCollection" && Array.isArray(obj.features)) {
    const poly = obj.features.find(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (f: any) => f?.geometry?.type === "Polygon" || f?.geometry?.type === "MultiPolygon"
    );
    if (poly) return ringFromGeoJson(poly.geometry);

    const points = obj.features
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .filter((f: any) => f?.geometry?.type === "Point")
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .map((f: any) => f.geometry.coordinates as LonLat);
    if (points.length >= 3) return points;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const line = obj.features.find((f: any) => f?.geometry?.type === "LineString");
    if (line) return line.geometry.coordinates as LonLat[];
    throw new Error("GeoJSON sem polígono, linha ou ≥3 pontos.");
  }

  if (obj?.type === "Feature") return ringFromGeoJson(obj.geometry);

  if (obj?.type === "Polygon") return obj.coordinates[0] as LonLat[];
  if (obj?.type === "MultiPolygon") return obj.coordinates[0][0] as LonLat[];
  if (obj?.type === "LineString") return obj.coordinates as LonLat[];

  // Bare array of [lon,lat] pairs
  if (Array.isArray(obj) && Array.isArray(obj[0])) return obj as LonLat[];

  throw new Error("Formato GeoJSON não reconhecido.");
}

// ─── Public API ───────────────────────────────────────────────────────────────
export function parseVerticesInput(raw: string): DrawnFeature {
  const trimmed = raw.trim();
  if (!trimmed) throw new Error("Nenhuma coordenada fornecida.");

  let coords: LonLat[];
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    let obj: unknown;
    try {
      obj = JSON.parse(trimmed);
    } catch {
      throw new Error("JSON inválido.");
    }
    coords = ringFromGeoJson(obj).filter(validLonLat);
  } else {
    coords = parseLatLonText(trimmed);
  }

  if (coords.length < 3) {
    throw new Error(
      `São necessários ao menos 3 vértices válidos (encontrei ${coords.length}).`
    );
  }

  // Close the ring if needed.
  const first = coords[0];
  const last = coords[coords.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    coords = [...coords, first];
  }

  return {
    type: "Feature",
    properties: {},
    geometry: { type: "Polygon", coordinates: [coords] },
  };
}
