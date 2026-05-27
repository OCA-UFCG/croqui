import type { Feature, FeatureCollection, Geometry, Polygon, MultiPolygon } from "geojson";

export type DrawMode = "idle" | "polygon" | "rectangle";

export interface MunicipioProps {
  CD_MUN: string;
  NM_MUN: string;
  NM_UF: string;
  NM_REGIAO: string;
  class_electre: number;
  class_label: string;
  Priorizacao: string | null;
  class_mc_prob: number | null;
  ranking_pos: number | null;
  area_deg45_ha: number | null;
}

export type MunicipioFeature = Feature<Polygon | MultiPolygon, MunicipioProps>;
export type MunicipiosCollection = FeatureCollection<Polygon | MultiPolygon, MunicipioProps>;

export interface GeometryStats {
  areaKm2: number;
  perimeterKm: number;
  centroid: [number, number]; // [lon, lat]
  bbox: [number, number, number, number];
  vertexCount: number;
}

export interface MunicipioOverlay {
  CD_MUN: string;
  NM_MUN: string;
  NM_UF: string;
  /** % of drawn polygon area that falls inside this municipality (0–100). */
  pctOfDrawn: number;
}

/** Per-class pixel counts from the IDT zonal analysis. */
export interface IdtClassCount {
  value: number;
  label: string;
  color: string;
  count: number;
  pct: number;
}

export interface IdtStats {
  classes: IdtClassCount[];
  totalPixels: number;
}

export interface PolygonResults {
  geometry: GeometryStats;
  overlay: MunicipioOverlay[];
  idt: IdtStats | null;
  idtError: string | null;
  idtLoading: boolean;
}

export interface LayerVisibility {
  /** id → visible flag */
  [layerId: string]: boolean;
}

export interface LayerOpacity {
  /** id → 0–100 */
  [layerId: string]: number;
}

export type DrawnFeature = Feature<Polygon, Record<string, unknown>>;
