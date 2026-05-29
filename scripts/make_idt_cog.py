"""Convert the Caatinga IDT GeoTIFF into a web-ready Cloud Optimized GeoTIFF.

Input:  public/data/raster/id_2021_recode_mask_clip_Caatinga.tif
        (EPSG:4674 / SIRGAS 2000, float32, classes 1–6 + float nodata)

Output: public/data/raster/idt_caatinga_cog.tif
        (EPSG:3857 / Web Mercator, uint8, classes 1–6, nodata 0, COG + overviews)

Why 3857 + uint8:
  - @geomatico/maplibre-cog-protocol only renders EPSG:3857 COGs.
  - The data is categorical (6 classes), so uint8 + DEFLATE compresses it to a
    fraction of the float32 original and keeps client-side reads fast.

Run once after dropping a new source raster:
    python scripts/make_idt_cog.py
"""

from __future__ import annotations

from pathlib import Path

import numpy as np
import rasterio
from rasterio.warp import calculate_default_transform, reproject, Resampling
from rio_cogeo.cogeo import cog_translate
from rio_cogeo.profiles import cog_profiles

# Raw source rasters live in raster_src/ (git-ignored, NOT under public/, so the
# 27 MB original isn't copied into the static export). Only the generated COG is
# written into public/data/raster/ and committed.
ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "raster_src" / "id_2021_recode_mask_clip_Caatinga.tif"
OUT_DIR = ROOT / "public" / "data" / "raster"
DST = OUT_DIR / "idt_caatinga_cog.tif"
TMP = OUT_DIR / "_idt_3857_uint8_tmp.tif"
DST_CRS = "EPSG:3857"


def main() -> None:
    print(f"Reading {SRC.name} ...")
    with rasterio.open(SRC) as src:
        src_data = src.read(1)
        # Recode: float nodata / NaN → 0; valid classes 1–6 cast to uint8.
        invalid = np.isnan(src_data)
        if src.nodata is not None:
            invalid |= src_data == src.nodata
        recoded = np.where(invalid, 0, src_data).astype("uint8")

        transform, width, height = calculate_default_transform(
            src.crs, DST_CRS, src.width, src.height, *src.bounds
        )
        print(f"  src: {src.crs} {src.width}x{src.height}")
        print(f"  dst: {DST_CRS} {width}x{height}")

        dst_arr = np.zeros((height, width), dtype="uint8")
        reproject(
            source=recoded,
            destination=dst_arr,
            src_transform=src.transform,
            src_crs=src.crs,
            dst_transform=transform,
            dst_crs=DST_CRS,
            resampling=Resampling.nearest,   # categorical → never interpolate
            src_nodata=0,
            dst_nodata=0,
        )

        profile = {
            "driver": "GTiff",
            "dtype": "uint8",
            "count": 1,
            "height": height,
            "width": width,
            "crs": DST_CRS,
            "transform": transform,
            "nodata": 0,
        }
        with rasterio.open(TMP, "w", **profile) as tmp:
            tmp.write(dst_arr, 1)

    print("  building COG (deflate + overviews) ...")
    cog_translate(
        TMP,
        DST,
        cog_profiles.get("deflate"),
        overview_resampling="nearest",
        quiet=True,
    )
    TMP.unlink(missing_ok=True)

    size_mb = DST.stat().st_size / 1024 / 1024
    print(f"  wrote {DST.name} ({size_mb:.2f} MB)")

    # Quick verification
    with rasterio.open(DST) as ds:
        vals, counts = np.unique(ds.read(1), return_counts=True)
        print(f"  verify: CRS={ds.crs}, dtype={ds.dtypes[0]}, "
              f"overviews={ds.overviews(1)}")
        print("  class counts:",
              {int(v): int(c) for v, c in zip(vals, counts)})
    print("Done.")


if __name__ == "__main__":
    main()
