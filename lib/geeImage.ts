// Server-only — builds an ee.Image from a declarative asset config.

export interface GeeAssetConfig {
  type: "image" | "imageCollection";
  id: string;
  band?: string;
  filterDate?: [string, string];
  reducer?: "mean" | "median" | "min" | "max" | "first";
  scale?: number;
}

/**
 * Load an `ee.Image` from a user-supplied asset config. For ImageCollections,
 * applies date filter + band selection + a scalar reducer so the result is a
 * single-band `ee.Image` ready for visualisation / sampling.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function buildEeImage(ee: any, asset: GeeAssetConfig): any {
  if (asset.type === "imageCollection") {
    let col = ee.ImageCollection(asset.id);
    if (asset.filterDate) {
      col = col.filterDate(asset.filterDate[0], asset.filterDate[1]);
    }
    if (asset.band) {
      col = col.select(asset.band);
    }
    const reducer = asset.reducer ?? "mean";
    switch (reducer) {
      case "mean":
        return col.mean();
      case "median":
        return col.median();
      case "min":
        return col.min();
      case "max":
        return col.max();
      case "first":
        return col.first();
      default:
        return col.mean();
    }
  }

  let img = ee.Image(asset.id);
  if (asset.band) {
    img = img.select(asset.band);
  }
  return img;
}
