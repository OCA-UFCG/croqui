"use client";

import { useEffect, useRef } from "react";
import maplibregl, {
  type Map as MaplibreMap,
  type GeoJSONSource,
  type MapMouseEvent,
} from "maplibre-gl";
import MapboxDraw from "@mapbox/mapbox-gl-draw";
import bbox from "@turf/bbox";

import { BASEMAP_STYLE, MAP_INIT, MUNICIPIOS_META } from "@/config/map";
import { theme } from "@/config/theme";
import { useStore } from "@/lib/store";
import type { DrawnFeature, MunicipiosCollection } from "@/types";
import { IDT_BRASIL } from "@/config/layers";
import { fetchIdtTileUrl } from "@/lib/fetchIdtStats";
import { setMapInstance } from "@/lib/mapInstance";
import { SearchBar } from "./SearchBar";
import { DrawToolbar } from "./DrawToolbar";
import { LayersPanel } from "./LayersPanel";
import { FloatingLegend } from "./FloatingLegend";

// ─── MapLibre / mapbox-gl-draw compat shim ──────────────────────────────────
// MapboxDraw was built for mapbox-gl-js classnames; MapLibre renames them.
// Patch the constants once at module load so Draw can find its controls.
const DrawConstants = (
  MapboxDraw as unknown as {
    constants: { classes: Record<string, string> };
  }
).constants;
DrawConstants.classes.CANVAS = "maplibregl-canvas";
DrawConstants.classes.CONTROL_BASE = "maplibregl-ctrl";
DrawConstants.classes.CONTROL_PREFIX = "maplibregl-ctrl-";
DrawConstants.classes.CONTROL_GROUP = "maplibregl-ctrl-group";
DrawConstants.classes.ATTRIBUTION = "maplibregl-ctrl-attrib";

const MUN_LAYER_ID = "municipios-c5"; // matches config/layers.ts id
const MUN_SOURCE_ID = "municipios-c5";
const MUN_FILL_LAYER = "municipios-c5-fill";
const MUN_OUTLINE_LAYER = "municipios-c5-outline";
const MUN_HIGHLIGHT_LAYER = "municipios-c5-highlight";

const IDT_LAYER_ID = "idt-brasil-2021"; // matches config/layers.ts id
const IDT_SOURCE_ID = "idt-brasil-2021";
const IDT_RASTER_LAYER = "idt-brasil-2021-raster";

interface MapViewProps {
  municipios: MunicipiosCollection | null;
}

export function MapView({ municipios }: MapViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MaplibreMap | null>(null);
  const drawRef = useRef<MapboxDraw | null>(null);
  const hoveredCodeRef = useRef<string | null>(null);

  const setDrawnFeature = useStore((s) => s.setDrawnFeature);
  const drawMode = useStore((s) => s.drawMode);
  const setDrawMode = useStore((s) => s.setDrawMode);
  const clearSignal = useStore((s) => s.drawnFeature); // re-render trigger only
  const setSelectedMunCode = useStore((s) => s.setSelectedMunCode);
  const selectedMunCode = useStore((s) => s.selectedMunCode);

  const layerVisibility = useStore((s) => s.layerVisibility);
  const layerOpacity = useStore((s) => s.layerOpacity);
  const rasterTileUrls = useStore((s) => s.rasterTileUrls);
  const setRasterTileUrl = useStore((s) => s.setRasterTileUrl);
  const setRasterLoading = useStore((s) => s.setRasterLoading);
  const setRasterError = useStore((s) => s.setRasterError);

  // ─── Init map once ─────────────────────────────────────────────────────────
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    // MapLibre 5 silently ignores `preserveDrawingBuffer` in MapOptions, so we
    // monkey-patch HTMLCanvasElement.getContext briefly to force the flag for
    // any WebGL context created during the next map init. Restored afterwards
    // so no other canvas is affected.
    const originalGetContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      type: string,
      attrs?: object
    ) {
      if (type === "webgl" || type === "webgl2") {
        attrs = { ...(attrs ?? {}), preserveDrawingBuffer: true };
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return (originalGetContext as any).call(this, type, attrs);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any;

    maplibregl.prewarm();

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: BASEMAP_STYLE,
      center: MAP_INIT.center,
      zoom: MAP_INIT.zoom,
      minZoom: MAP_INIT.minZoom,
      maxZoom: MAP_INIT.maxZoom,
      attributionControl: { compact: true },
      cancelPendingTileRequestsWhileZooming: true,
      fadeDuration: 0,
    });

    // Restore so no other canvas is affected
    HTMLCanvasElement.prototype.getContext = originalGetContext;

    mapRef.current = map;
    setMapInstance(map);

    // ─── Controls (top-right) ────────────────────────────────────────────────
    map.addControl(new maplibregl.NavigationControl({ showCompass: true }), "top-right");
    map.addControl(
      new maplibregl.GeolocateControl({
        positionOptions: { enableHighAccuracy: true },
        trackUserLocation: true,
        showAccuracyCircle: true,
        fitBoundsOptions: { maxZoom: 12 },
      }),
      "top-right"
    );
    map.addControl(
      new maplibregl.ScaleControl({ maxWidth: 120, unit: "metric" }),
      "bottom-left"
    );

    // ─── Draw control (no built-in UI; we drive it via DrawToolbar) ─────────
    const draw = new MapboxDraw({
      displayControlsDefault: false,
      controls: {},
      defaultMode: "simple_select",
      styles: drawStyles,
    });
    drawRef.current = draw;
    // mapbox-gl-draw expects IControl shape that maplibre also implements.
    map.addControl(draw as unknown as maplibregl.IControl, "top-right");

    const onDrawChange = () => {
      const fc = draw.getAll();
      if (fc.features.length === 0) {
        setDrawnFeature(null);
        return;
      }
      // Keep only the most recent polygon (single-drawing app)
      const last = fc.features[fc.features.length - 1] as unknown as DrawnFeature;
      if (last.geometry.type !== "Polygon") return;
      // Remove older features so the user sees only one
      if (fc.features.length > 1) {
        fc.features.slice(0, -1).forEach((f) => draw.delete(String(f.id)));
      }
      setDrawnFeature(last);
    };

    map.on("draw.create", onDrawChange);
    map.on("draw.update", onDrawChange);
    map.on("draw.delete", () => setDrawnFeature(null));
    map.on("draw.modechange", (e: { mode: string }) => {
      if (e.mode === "simple_select" || e.mode === "direct_select") setDrawMode("idle");
    });

    return () => {
      setMapInstance(null);
      map.remove();
      mapRef.current = null;
      drawRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ─── Add municipios source/layer once data + style are ready ──────────────
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !municipios) return;

    const addLayers = () => {
      if (map.getSource(MUN_SOURCE_ID)) return;

      map.addSource(MUN_SOURCE_ID, {
        type: "geojson",
        data: municipios,
        promoteId: "CD_MUN",
      });

      map.addLayer({
        id: MUN_FILL_LAYER,
        type: "fill",
        source: MUN_SOURCE_ID,
        paint: {
          "fill-color": theme.colors.priorityRed,
          "fill-opacity": [
            "case",
            ["boolean", ["feature-state", "selected"], false],
            0.45,
            ["boolean", ["feature-state", "hover"], false],
            0.28,
            0.14,
          ],
        },
      });

      map.addLayer({
        id: MUN_OUTLINE_LAYER,
        type: "line",
        source: MUN_SOURCE_ID,
        paint: {
          "line-color": theme.colors.priorityRed,
          "line-width": 0.8,
          "line-opacity": 0.85,
        },
      });

      map.addLayer({
        id: MUN_HIGHLIGHT_LAYER,
        type: "line",
        source: MUN_SOURCE_ID,
        paint: {
          "line-color": theme.colors.priorityRedDark,
          "line-width": [
            "case",
            ["boolean", ["feature-state", "selected"], false],
            2.5,
            0,
          ],
        },
      });

      // ─── Hover ───────────────────────────────────────────────────────────
      map.on("mousemove", MUN_FILL_LAYER, (e: MapMouseEvent & { features?: maplibregl.MapGeoJSONFeature[] }) => {
        map.getCanvas().style.cursor = "pointer";
        const code = e.features?.[0]?.id as string | undefined;
        if (!code || code === hoveredCodeRef.current) return;
        if (hoveredCodeRef.current) {
          map.setFeatureState(
            { source: MUN_SOURCE_ID, id: hoveredCodeRef.current },
            { hover: false }
          );
        }
        hoveredCodeRef.current = code;
        map.setFeatureState({ source: MUN_SOURCE_ID, id: code }, { hover: true });
      });

      map.on("mouseleave", MUN_FILL_LAYER, () => {
        map.getCanvas().style.cursor = "";
        if (hoveredCodeRef.current) {
          map.setFeatureState(
            { source: MUN_SOURCE_ID, id: hoveredCodeRef.current },
            { hover: false }
          );
          hoveredCodeRef.current = null;
        }
      });

      // ─── Click → select & fit ───────────────────────────────────────────
      map.on("click", MUN_FILL_LAYER, (e: MapMouseEvent & { features?: maplibregl.MapGeoJSONFeature[] }) => {
        const f = e.features?.[0];
        if (!f) return;
        const code = String(f.id);
        setSelectedMunCode(code);
      });

      // ─── Fit to bbox of class-5 on first load ───────────────────────────
      map.fitBounds(MUNICIPIOS_META.bbox as [number, number, number, number], {
        padding: 40,
        duration: 600,
      });
    };

    if (map.isStyleLoaded()) addLayers();
    else map.once("load", addLayers);
  }, [municipios, setSelectedMunCode]);

  // ─── React to drawMode changes ────────────────────────────────────────────
  useEffect(() => {
    const draw = drawRef.current;
    if (!draw) return;
    if (drawMode === "polygon") draw.changeMode("draw_polygon");
    else if (drawMode === "idle") draw.changeMode("simple_select");
  }, [drawMode]);

  // ─── Clear drawing when store says so ─────────────────────────────────────
  useEffect(() => {
    const draw = drawRef.current;
    if (!draw) return;
    if (clearSignal === null) {
      draw.deleteAll();
    }
  }, [clearSignal]);

  // ─── React to municipios visibility / opacity ─────────────────────────────
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.getLayer(MUN_FILL_LAYER)) return;
    const visible = layerVisibility[MUN_LAYER_ID] !== false;
    const op = (layerOpacity[MUN_LAYER_ID] ?? 100) / 100;
    const vis = visible ? "visible" : "none";
    for (const id of [MUN_FILL_LAYER, MUN_OUTLINE_LAYER, MUN_HIGHLIGHT_LAYER]) {
      if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", vis);
    }
    if (map.getLayer(MUN_OUTLINE_LAYER)) {
      map.setPaintProperty(MUN_OUTLINE_LAYER, "line-opacity", 0.7 * op);
    }
  }, [layerVisibility, layerOpacity]);

  // ─── React to IDT raster visibility / opacity (fetch tile URL on demand) ─
  const idtFetchPromiseRef = useRef<Promise<void> | null>(null);
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const visible = !!layerVisibility[IDT_LAYER_ID];
    const op = (layerOpacity[IDT_LAYER_ID] ?? 100) / 100;

    const ensureSourceAndLayer = (tileUrl: string) => {
      if (!map.getSource(IDT_SOURCE_ID)) {
        map.addSource(IDT_SOURCE_ID, {
          type: "raster",
          tiles: [tileUrl],
          tileSize: 256,
        });
      }
      if (!map.getLayer(IDT_RASTER_LAYER)) {
        const beforeId = map.getLayer(MUN_FILL_LAYER) ? MUN_FILL_LAYER : undefined;
        map.addLayer(
          {
            id: IDT_RASTER_LAYER,
            type: "raster",
            source: IDT_SOURCE_ID,
            paint: { "raster-opacity": op },
          },
          beforeId
        );
      } else {
        map.setPaintProperty(IDT_RASTER_LAYER, "raster-opacity", op);
      }
    };

    if (visible) {
      const cached = rasterTileUrls[IDT_LAYER_ID];
      if (cached) {
        if (map.isStyleLoaded()) ensureSourceAndLayer(cached);
        else map.once("load", () => ensureSourceAndLayer(cached));
        if (map.getLayer(IDT_RASTER_LAYER))
          map.setLayoutProperty(IDT_RASTER_LAYER, "visibility", "visible");
        return;
      }
      // Fetch once
      if (!idtFetchPromiseRef.current) {
        setRasterLoading(IDT_LAYER_ID, true);
        setRasterError(IDT_LAYER_ID, null);
        idtFetchPromiseRef.current = fetchIdtTileUrl()
          .then((url) => {
            setRasterTileUrl(IDT_LAYER_ID, url);
            if (map.isStyleLoaded()) ensureSourceAndLayer(url);
            else map.once("load", () => ensureSourceAndLayer(url));
          })
          .catch((err: Error) => {
            console.error("[IDT tile fetch] error:", err);
            setRasterError(IDT_LAYER_ID, err.message);
          })
          .finally(() => {
            setRasterLoading(IDT_LAYER_ID, false);
            idtFetchPromiseRef.current = null;
          });
      }
    } else {
      // Hide layer (keep source for fast re-show)
      if (map.getLayer(IDT_RASTER_LAYER)) {
        map.setLayoutProperty(IDT_RASTER_LAYER, "visibility", "none");
      }
    }
  }, [
    layerVisibility,
    layerOpacity,
    rasterTileUrls,
    setRasterTileUrl,
    setRasterLoading,
    setRasterError,
  ]);

  // ─── Highlight selected municipality + fit to it ──────────────────────────
  const lastSelectedRef = useRef<string | null>(null);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !municipios) return;
    if (!map.getSource(MUN_SOURCE_ID)) return;

    if (lastSelectedRef.current && lastSelectedRef.current !== selectedMunCode) {
      map.setFeatureState(
        { source: MUN_SOURCE_ID, id: lastSelectedRef.current },
        { selected: false }
      );
    }
    if (selectedMunCode) {
      map.setFeatureState(
        { source: MUN_SOURCE_ID, id: selectedMunCode },
        { selected: true }
      );
      // Find feature → fit
      const feature = municipios.features.find(
        (f) => f.properties.CD_MUN === selectedMunCode
      );
      if (feature) {
        const bb = bbox(feature) as [number, number, number, number];
        map.fitBounds(bb, { padding: 80, duration: 600, maxZoom: 11 });
      }
    }
    lastSelectedRef.current = selectedMunCode;
  }, [selectedMunCode, municipios]);

  return (
    <>
      <div ref={containerRef} style={{ position: "absolute", inset: 0 }} />
      <SearchBar municipios={municipios} />
      <LayersPanel />
      <FloatingLegend />
      <DrawToolbar />
    </>
  );
}

// ─── Drawing styles ──────────────────────────────────────────────────────────
// Yellow polygon with a dark halo behind the stroke. The halo (drawnHalo)
// is rendered first and slightly wider, so the bright yellow stroke on top
// stays legible against any underlying colour (red municipios + IDT raster).
const drawStyles = [
  // Fill — light, just a tint so the area is visible
  {
    id: "gl-draw-polygon-fill-inactive",
    type: "fill",
    filter: ["all", ["==", "active", "false"], ["==", "$type", "Polygon"], ["!=", "mode", "static"]],
    paint: { "fill-color": theme.colors.drawnYellow, "fill-opacity": 0.18 },
  },
  {
    id: "gl-draw-polygon-fill-active",
    type: "fill",
    filter: ["all", ["==", "active", "true"], ["==", "$type", "Polygon"]],
    paint: { "fill-color": theme.colors.drawnYellow, "fill-opacity": 0.22 },
  },

  // Halo (dark slate, wider) — drawn behind the bright stroke
  {
    id: "gl-draw-polygon-halo-inactive",
    type: "line",
    filter: ["all", ["==", "active", "false"], ["==", "$type", "Polygon"], ["!=", "mode", "static"]],
    layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": theme.colors.drawnHalo, "line-width": 6, "line-opacity": 0.9 },
  },
  {
    id: "gl-draw-polygon-halo-active",
    type: "line",
    filter: ["all", ["==", "active", "true"], ["==", "$type", "Polygon"]],
    layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": theme.colors.drawnHalo, "line-width": 6, "line-opacity": 0.9 },
  },

  // Main stroke — bright yellow on top of the halo
  {
    id: "gl-draw-polygon-stroke-inactive",
    type: "line",
    filter: ["all", ["==", "active", "false"], ["==", "$type", "Polygon"], ["!=", "mode", "static"]],
    layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": theme.colors.drawnYellow, "line-width": 3 },
  },
  {
    id: "gl-draw-polygon-stroke-active",
    type: "line",
    filter: ["all", ["==", "active", "true"], ["==", "$type", "Polygon"]],
    layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": theme.colors.drawnYellow, "line-width": 3, "line-dasharray": [0.2, 2] },
  },

  // Vertices — yellow with dark halo ring
  {
    id: "gl-draw-polygon-and-line-vertex-inactive",
    type: "circle",
    filter: ["all", ["==", "meta", "vertex"], ["==", "$type", "Point"], ["!=", "mode", "static"]],
    paint: {
      "circle-radius": 5,
      "circle-color": theme.colors.drawnYellow,
      "circle-stroke-color": theme.colors.drawnHalo,
      "circle-stroke-width": 2,
    },
  },
  {
    id: "gl-draw-polygon-midpoint",
    type: "circle",
    filter: ["all", ["==", "meta", "midpoint"], ["==", "$type", "Point"]],
    paint: {
      "circle-radius": 3,
      "circle-color": theme.colors.drawnYellow,
      "circle-stroke-color": theme.colors.drawnHalo,
      "circle-stroke-width": 1,
    },
  },
];
