// Registers the COG protocol with MapLibre and wires the IDT categorical
// palette via a per-pixel color function. Client-side only — no server.

import maplibregl from "maplibre-gl";
import { cogProtocol, setColorFunction } from "@geomatico/maplibre-cog-protocol";
import { IDT_CAATINGA } from "@/config/layers";

let registered = false;

/** Absolute `cog://` URL the protocol expects (needs a full origin). */
export function idtCogUrl(): string {
  return `cog://${window.location.origin}${IDT_CAATINGA.cogPath}`;
}

/** Plain https URL (for geotiff.js range reads in the stats module). */
export function idtHttpUrl(): string {
  return `${window.location.origin}${IDT_CAATINGA.cogPath}`;
}

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

/**
 * Register the `cog://` protocol and the IDT color function. Idempotent —
 * safe to call on every MapView mount (HMR re-runs included).
 */
export function registerIdtCog(): void {
  if (registered) return;
  registered = true;

  maplibregl.addProtocol("cog", cogProtocol);

  const lut: Record<number, [number, number, number]> = {};
  for (const c of IDT_CAATINGA.classes) lut[c.value] = hexToRgb(c.color);

  // IMPORTANT: the cog protocol keys the renderer store by the plain URL
  // (without the `cog://` prefix), so register with idtHttpUrl(), not idtCogUrl().
  setColorFunction(idtHttpUrl(), (pixel, color) => {
    const v = pixel[0];
    const rgb = lut[v];
    if (rgb) {
      color[0] = rgb[0];
      color[1] = rgb[1];
      color[2] = rgb[2];
      color[3] = 255;
    } else {
      // nodata (0) or unexpected value → transparent
      color[0] = 0;
      color[1] = 0;
      color[2] = 0;
      color[3] = 0;
    }
  });
}
