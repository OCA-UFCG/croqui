"""Convert electre_tri_b_por_estado.gpkg into a slimmed GeoJSON for the app.

Filters: class_electre == 5 (highest priority).
Simplifies geometries to ~0.001 deg (~100m at the equator) for web rendering.
Keeps only the columns needed by the UI / stats.

Run once, before `npm run dev`. Output:
  public/data/municipios_c5.geojson
  public/data/municipios_c5_meta.json   (bbox + counts, for the MapView)
"""

from __future__ import annotations

import json
from pathlib import Path

import geopandas as gpd

# ─── Paths ────────────────────────────────────────────────────────────────────
ROOT = Path(__file__).resolve().parent.parent
GPKG = ROOT.parent / "electre_tri_b_por_estado.gpkg"
OUT_DIR = ROOT / "public" / "data"
OUT_GEOJSON = OUT_DIR / "municipios_c5.geojson"
OUT_META = OUT_DIR / "municipios_c5_meta.json"

# ─── Config ───────────────────────────────────────────────────────────────────
KEEP_COLS = [
    "CD_MUN",
    "NM_MUN",
    "NM_UF",
    "NM_REGIAO",
    "class_electre",
    "class_label",
    "Priorizacao",
    "class_mc_prob",
    "ranking_pos",
    "area_deg45_ha",
]
SIMPLIFY_TOLERANCE = 0.001  # ~100 m at equator, fine for web at zoom ≤ 11


def main() -> None:
    print(f"Reading {GPKG.name} ...")
    gdf = gpd.read_file(GPKG, layer="classificacao")
    print(f"  total rows: {len(gdf)}")

    # Reproject to EPSG:4326 if needed (gpkg already says 4326 but be safe)
    if gdf.crs is None or gdf.crs.to_epsg() != 4326:
        gdf = gdf.to_crs(epsg=4326)

    c5 = gdf[gdf["class_electre"] == 5].copy()
    print(f"  class=5 rows: {len(c5)}")

    cols = [c for c in KEEP_COLS if c in c5.columns]
    c5 = c5[cols + ["geometry"]]

    # Simplify in-place (topology-aware via shapely)
    c5["geometry"] = c5["geometry"].simplify(SIMPLIFY_TOLERANCE, preserve_topology=True)

    # Round numeric attributes for smaller output
    if "area_deg45_ha" in c5.columns:
        c5["area_deg45_ha"] = c5["area_deg45_ha"].round(2)

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    if OUT_GEOJSON.exists():
        OUT_GEOJSON.unlink()
    c5.to_file(OUT_GEOJSON, driver="GeoJSON")
    size_mb = OUT_GEOJSON.stat().st_size / 1024 / 1024
    print(f"  wrote {OUT_GEOJSON.name} ({size_mb:.2f} MB)")

    # Metadata: bbox, centroid, UF counts
    bounds = c5.total_bounds  # minx, miny, maxx, maxy
    uf_counts = (
        c5.groupby("NM_UF").size().sort_values(ascending=False).to_dict()
    )
    meta = {
        "feature_count": int(len(c5)),
        "bbox": [float(b) for b in bounds],
        "center": [
            float((bounds[0] + bounds[2]) / 2),
            float((bounds[1] + bounds[3]) / 2),
        ],
        "uf_counts": {k: int(v) for k, v in uf_counts.items()},
        "source": GPKG.name,
        "filter": "class_electre == 5",
        "simplify_tolerance_deg": SIMPLIFY_TOLERANCE,
    }
    OUT_META.write_text(json.dumps(meta, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"  wrote {OUT_META.name}")
    print("Done.")


if __name__ == "__main__":
    main()
