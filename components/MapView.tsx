"use client";

import { useEffect, useRef } from "react";
import maplibregl, {
  type Map as MaplibreMap,
  type MapMouseEvent,
} from "maplibre-gl";
import MapboxDraw from "@mapbox/mapbox-gl-draw";
import bbox from "@turf/bbox";

import { BLANK_STYLE, MAP_INIT, MUNICIPIOS_META } from "@/config/map";
import { getBasemap } from "@/config/basemaps";
import { theme } from "@/config/theme";
import { useStore } from "@/lib/store";
import type { DrawnFeature, MunicipiosCollection } from "@/types";
import { IDT_CAATINGA } from "@/config/layers";
import { registerIdtCog, idtCogUrl } from "@/lib/idtCog";
import { setMapInstance } from "@/lib/mapInstance";
import { SearchBar } from "./SearchBar";
import { DrawToolbar } from "./DrawToolbar";
import { LayersPanel } from "./LayersPanel";
import { FloatingLegend } from "./FloatingLegend";
import { BasemapSwitcher } from "./BasemapSwitcher";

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

const IDT_LAYER_ID = IDT_CAATINGA.id; // matches config/layers.ts id
const IDT_SOURCE_ID = "idt-caatinga-cog";
const IDT_RASTER_LAYER = "idt-caatinga-raster";

const BASEMAP_SOURCE_ID = "basemap";
const BASEMAP_LAYER_ID = "basemap-raster";

/**
 * Run `cb` as soon as the map can accept addSource/addLayer — i.e. once
 * `isStyleLoaded()` is true. Polls instead of relying on a single event:
 *   - `once("load")` never re-fires if load already happened (toggling a layer
 *     after the map loaded would hang).
 *   - the last `styledata` can fire *before* `isStyleLoaded()` flips true.
 *   - `idle` may never fire if the map is wedged (e.g. transform stuck at 0×0).
 * Polling sidesteps all three. Gives up silently after ~15 s.
 */
function whenStyleReady(map: MaplibreMap, cb: () => void): void {
  if (map.isStyleLoaded()) {
    cb();
    return;
  }
  let tries = 0;
  const id = window.setInterval(() => {
    if (map.isStyleLoaded()) {
      window.clearInterval(id);
      cb();
    } else if (tries++ > 150) {
      window.clearInterval(id);
    }
  }, 100);
}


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
  const pendingImport = useStore((s) => s.pendingImport);
  const setPendingImport = useStore((s) => s.setPendingImport);

  const layerVisibility = useStore((s) => s.layerVisibility);
  const layerOpacity = useStore((s) => s.layerOpacity);
  const basemapId = useStore((s) => s.basemapId);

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
    registerIdtCog(); // adds the cog:// protocol + IDT color function (idempotent)

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: BLANK_STYLE,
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
    // In some embed/preview layouts the map is constructed before the container
    // has its final size, leaving the transform at 0×0 so no tiles are ever
    // requested and the style never finishes loading. Nudge resize a few times
    // early on to recompute the transform.
    const resizeKicks = [0, 150, 400, 1000, 2000].map((d) =>
      window.setTimeout(() => map.resize(), d)
    );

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
      resizeKicks.forEach((t) => window.clearTimeout(t));
      setMapInstance(null);
      map.remove();
      mapRef.current = null;
      drawRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ─── Basemap raster (swap on basemapId change, kept at the bottom) ────────
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const basemap = getBasemap(basemapId);

    const applyBasemap = () => {
      if (map.getLayer(BASEMAP_LAYER_ID)) map.removeLayer(BASEMAP_LAYER_ID);
      if (map.getSource(BASEMAP_SOURCE_ID)) map.removeSource(BASEMAP_SOURCE_ID);

      map.addSource(BASEMAP_SOURCE_ID, {
        type: "raster",
        tiles: [basemap.url],
        tileSize: 256,
        attribution: basemap.attribution,
        maxzoom: basemap.maxZoom,
      });
      // Insert just above the background layer so every other layer (municípios,
      // IDT, drawing) stays on top.
      const beforeId = map.getLayer("background")
        ? map.getStyle().layers.find((l) => l.id !== "background")?.id
        : map.getStyle().layers[0]?.id;
      map.addLayer(
        { id: BASEMAP_LAYER_ID, type: "raster", source: BASEMAP_SOURCE_ID },
        beforeId
      );
    };

    whenStyleReady(map, applyBasemap);
  }, [basemapId]);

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
        // While drawing, leave the crosshair cursor and don't highlight.
        if (useStore.getState().drawMode !== "idle") return;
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
        if (useStore.getState().drawMode !== "idle") return;
        map.getCanvas().style.cursor = "";
        if (hoveredCodeRef.current) {
          map.setFeatureState(
            { source: MUN_SOURCE_ID, id: hoveredCodeRef.current },
            { hover: false }
          );
          hoveredCodeRef.current = null;
        }
      });

      // ─── Click → select & fit (ignored while drawing) ───────────────────
      map.on("click", MUN_FILL_LAYER, (e: MapMouseEvent & { features?: maplibregl.MapGeoJSONFeature[] }) => {
        // During drawing a click is a vertex, not a municipality selection.
        if (useStore.getState().drawMode !== "idle") return;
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

    whenStyleReady(map, addLayers);
  }, [municipios, setSelectedMunCode]);

  // ─── React to drawMode changes ────────────────────────────────────────────
  useEffect(() => {
    const draw = drawRef.current;
    const map = mapRef.current;
    if (!draw || !map) return;
    if (drawMode === "polygon") {
      draw.changeMode("draw_polygon");
      // Crosshair signals "drawing" instead of the default grab/hand cursor.
      // Force it directly (and via CSS class) so the municípios hover handler,
      // which we suppress during draw, doesn't fight it.
      map.getCanvas().style.cursor = "crosshair";
      map.getContainer().classList.add("croqui-drawing");
    } else if (drawMode === "idle") {
      draw.changeMode("simple_select");
      map.getCanvas().style.cursor = "";
      map.getContainer().classList.remove("croqui-drawing");
    }
  }, [drawMode]);

  // ─── Clear drawing when store says so ─────────────────────────────────────
  useEffect(() => {
    const draw = drawRef.current;
    if (!draw) return;
    if (clearSignal === null) {
      draw.deleteAll();
    }
  }, [clearSignal]);

  // ─── Consume an imported polygon → load it into MapboxDraw + fit ──────────
  useEffect(() => {
    if (!pendingImport) return;
    const draw = drawRef.current;
    const map = mapRef.current;
    if (!draw || !map) return;

    draw.deleteAll();
    draw.add(pendingImport);
    setDrawMode("idle");
    setDrawnFeature(pendingImport);

    const bb = bbox(pendingImport) as [number, number, number, number];
    map.fitBounds(bb, { padding: 80, duration: 600, maxZoom: 13 });

    setPendingImport(null);
  }, [pendingImport, setDrawnFeature, setDrawMode, setPendingImport]);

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

  // ─── React to IDT (COG) visibility / opacity ─────────────────────────────
  // The cog:// protocol renders tiles client-side from the static COG — no
  // fetch, no loading/error state, no tile-URL cache needed.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const visible = !!layerVisibility[IDT_LAYER_ID];
    const op = (layerOpacity[IDT_LAYER_ID] ?? 100) / 100;

    const ensureSourceAndLayer = () => {
      if (!map.getSource(IDT_SOURCE_ID)) {
        map.addSource(IDT_SOURCE_ID, {
          type: "raster",
          url: idtCogUrl(),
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
        map.setLayoutProperty(IDT_RASTER_LAYER, "visibility", "visible");
      }
    };

    if (visible) {
      whenStyleReady(map, ensureSourceAndLayer);
    } else if (map.getLayer(IDT_RASTER_LAYER)) {
      map.setLayoutProperty(IDT_RASTER_LAYER, "visibility", "none");
    }
  }, [layerVisibility, layerOpacity]);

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
      <BasemapSwitcher />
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
