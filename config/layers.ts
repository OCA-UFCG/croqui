// Single source of truth for the layers the app exposes.
// Kept tiny on purpose — one vector (the class-5 priority municipalities) and
// one raster (IDT Brasil 2021 via Google Earth Engine).

export interface RasterClass {
  value: number;
  label: string;
  color: string;
}

export interface GeeRasterLayer {
  id: string;
  name: string;
  shortName: string;
  description: string;
  asset: {
    type: "image";
    id: string;
    scale: number;
  };
  visParams: {
    min: number;
    max: number;
    palette: string[];
  };
  classes: RasterClass[];
  defaultVisible: boolean;
  defaultOpacity: number;
}

export interface VectorLayer {
  id: string;
  name: string;
  shortName: string;
  description: string;
  url: string;
  promoteId: string;
  defaultVisible: boolean;
  defaultOpacity: number;
  color: string;
}

// ─── Vector layers ───────────────────────────────────────────────────────────
export const VECTOR_LAYERS: VectorLayer[] = [
  {
    id: "municipios-c5",
    name: "Municípios C5 — Alta Prioridade",
    shortName: "Alta Prioridade (C5)",
    description:
      "249 municípios de alta prioridade (C5) para combate à desertificação, distribuídos em 9 UFs do semiárido brasileiro.",
    url: "/data/municipios_c5.geojson",
    promoteId: "CD_MUN",
    defaultVisible: true,
    defaultOpacity: 100,
    color: "#dc2626",
  },
];

// ─── Raster layers ───────────────────────────────────────────────────────────
// IDT Brasil 2021 — categorical (1..6, where 6 = Conservado, 1 = Nível 5).
export const IDT_BRASIL: GeeRasterLayer = {
  id: "idt-brasil-2021",
  name: "Índice de Degradação das Terras — Brasil 2021",
  shortName: "IDT Brasil 2021",
  description:
    "Indicador categórico (1–6) do grau de degradação das terras no Brasil em 2021. 6 = Conservado, 1 = Nível 5 (mais degradado).",
  asset: {
    type: "image",
    id: "projects/ee-ulissesalencar17/assets/Index_Degradacao_v4_2021",
    scale: 500,
  },
  visParams: {
    min: 1,
    max: 6,
    palette: ["#7000a8", "#b93289", "#e87158", "#fec855", "#12f007", "#202f1c"],
  },
  classes: [
    { value: 6, label: "Conservado", color: "#202f1c" },
    { value: 5, label: "Nível 1", color: "#12f007" },
    { value: 4, label: "Nível 2", color: "#fec855" },
    { value: 3, label: "Nível 3", color: "#e87158" },
    { value: 2, label: "Nível 4", color: "#b93289" },
    { value: 1, label: "Nível 5", color: "#7000a8" },
  ],
  defaultVisible: false,
  defaultOpacity: 80,
};

export const RASTER_LAYERS: GeeRasterLayer[] = [IDT_BRASIL];
