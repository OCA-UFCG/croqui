// Client-side zonal stats for the IDT COG. Reads only the pixel window covering
// the drawn polygon (via geotiff.js HTTP Range Requests), projects the polygon
// to the COG's EPSG:3857 grid, and counts pixels per class by point-in-polygon.

import { fromUrl, type GeoTIFF, type TypedArray } from "geotiff";
import { IDT_CAATINGA } from "@/config/layers";
import { idtHttpUrl } from "@/lib/idtCog";
import type { DrawnFeature, IdtStats } from "@/types";

const EARTH_R = 6378137; // Web Mercator sphere radius

/** EPSG:4326 (lng/lat degrees) → EPSG:3857 (meters). */
function lngLatToMercator(lng: number, lat: number): [number, number] {
  const x = (lng * Math.PI) / 180 * EARTH_R;
  const clampedLat = Math.max(-85.06, Math.min(85.06, lat));
  const y =
    EARTH_R * Math.log(Math.tan(Math.PI / 4 + (clampedLat * Math.PI) / 180 / 2));
  return [x, y];
}

/** Ray-casting point-in-polygon, coords already in the same CRS as the ring. */
function pointInRing(x: number, y: number, ring: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersect =
      yi > y !== yj > y &&
      x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

// Cache the GeoTIFF handle — fromUrl reads only the header, tiles fetched lazily.
let tiffPromise: Promise<GeoTIFF> | null = null;
function getTiff(): Promise<GeoTIFF> {
  if (!tiffPromise) tiffPromise = fromUrl(idtHttpUrl());
  return tiffPromise;
}

export async function computeIdtZonalStats(
  drawn: DrawnFeature
): Promise<IdtStats> {
  const tiff = await getTiff();
  const image = await tiff.getImage();
  const [ox, oy] = image.getOrigin(); // top-left corner, 3857 meters
  const [rx, ry] = image.getResolution(); // ry is negative
  const width = image.getWidth();
  const height = image.getHeight();

  // Project the polygon ring to 3857 and get its bbox.
  const ring = drawn.geometry.coordinates[0].map(([lng, lat]) =>
    lngLatToMercator(lng, lat)
  );
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of ring) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }

  // Convert bbox → pixel window, clamped to the image.
  const left = Math.max(0, Math.floor((minX - ox) / rx));
  const right = Math.min(width, Math.ceil((maxX - ox) / rx));
  const top = Math.max(0, Math.floor((maxY - oy) / ry)); // ry<0
  const bottom = Math.min(height, Math.ceil((minY - oy) / ry));

  if (right <= left || bottom <= top) {
    throw new Error("Polígono fora da extensão da Caatinga.");
  }

  const wWidth = right - left;
  const wHeight = bottom - top;
  const rasters = await image.readRasters({
    window: [left, top, right, bottom],
  });
  const band = rasters[0] as TypedArray;

  // Per-class ground area in m². Web Mercator inflates area by 1/cos²(lat),
  // so we scale each pixel's mercator area by cos²(lat) to get true ground area.
  // cos²(lat) is constant along a row, so we compute it once per row.
  const mercPixelArea = Math.abs(rx * ry);
  const areaByClass: Record<number, number> = {};
  let totalAreaM2 = 0;

  for (let r = 0; r < wHeight; r++) {
    const cy = oy + (top + r + 0.5) * ry; // pixel center Y in 3857
    const lat = 2 * Math.atan(Math.exp(cy / EARTH_R)) - Math.PI / 2; // radians
    const cosLat = Math.cos(lat);
    const pixelGroundArea = mercPixelArea * cosLat * cosLat;
    for (let c = 0; c < wWidth; c++) {
      const v = band[r * wWidth + c];
      if (v === IDT_CAATINGA.nodata) continue;
      const cx = ox + (left + c + 0.5) * rx; // pixel center X in 3857
      if (!pointInRing(cx, cy, ring)) continue;
      areaByClass[v] = (areaByClass[v] ?? 0) + pixelGroundArea;
      totalAreaM2 += pixelGroundArea;
    }
  }

  if (totalAreaM2 === 0) {
    throw new Error("Nenhum pixel de IDT dentro do polígono.");
  }

  const classes = IDT_CAATINGA.classes.map((cls) => {
    const m2 = areaByClass[cls.value] ?? 0;
    return {
      value: cls.value,
      label: cls.label,
      color: cls.color,
      areaHa: m2 / 10_000,
      pct: (m2 / totalAreaM2) * 100,
    };
  });

  return { classes, totalAreaHa: totalAreaM2 / 10_000 };
}
