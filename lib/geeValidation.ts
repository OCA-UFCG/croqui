import type { GeeAssetConfig } from "./geeImage";

/** Runtime validator for {@link GeeAssetConfig}. */
export function isValidAsset(a: unknown): a is GeeAssetConfig {
  if (!a || typeof a !== "object") return false;
  const { type, id } = a as { type?: string; id?: string };
  return (
    (type === "image" || type === "imageCollection") &&
    typeof id === "string" &&
    id.length > 0
  );
}
