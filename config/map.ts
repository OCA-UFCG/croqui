// Initial map setup, derived from public/data/municipios_c5_meta.json.
// Hard-coded so the MapView doesn't need to fetch the meta file before init.

import meta from "@/public/data/municipios_c5_meta.json";

export const MAP_INIT = {
  center: meta.center as [number, number],
  bbox: meta.bbox as [number, number, number, number],
  zoom: 5,
  minZoom: 3,
  maxZoom: 18,
  bearing: 0,
  pitch: 0,
};

// Carto Positron — clean grayscale basemap, free under CC-BY.
export const BASEMAP_STYLE =
  "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json";

export const MUNICIPIOS_C5_URL = "/data/municipios_c5.geojson";

export const MUNICIPIOS_META = meta;
