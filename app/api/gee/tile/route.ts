import { NextResponse } from "next/server";
import { initGee, getEe } from "@/lib/geeAuth";
import { buildEeImage, type GeeAssetConfig } from "@/lib/geeImage";
import { isValidAsset } from "@/lib/geeValidation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface ReqBody {
  asset: GeeAssetConfig;
  visParams?: { min?: number; max?: number; palette?: string[] };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function promisifyGetMap(image: any, visParams: Record<string, unknown>): Promise<{ urlFormat: string }> {
  return new Promise((resolve, reject) => {
    image.getMap(visParams, (result: unknown, err: unknown) => {
      if (err) {
        reject(new Error(`ee.Image.getMap failed: ${String(err)}`));
        return;
      }
      const r = result as { urlFormat?: string };
      if (!r || typeof r.urlFormat !== "string") {
        reject(new Error("ee.Image.getMap returned no urlFormat"));
        return;
      }
      resolve(r as { urlFormat: string });
    });
  });
}

export async function POST(req: Request) {
  let body: ReqBody;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!isValidAsset(body.asset)) {
    return NextResponse.json(
      { error: 'asset must be { type: "image" | "imageCollection", id: string }' },
      { status: 400 }
    );
  }

  try {
    await initGee();
  } catch (err) {
    return NextResponse.json(
      { error: `Earth Engine auth failed: ${(err as Error).message}` },
      { status: 500 }
    );
  }

  const ee = getEe();
  const { asset, visParams: vp } = body;

  try {
    const image = buildEeImage(ee, asset);
    const palette = (vp?.palette ?? []).map((c) => c.replace("#", ""));
    const visParams: Record<string, unknown> = {};
    if (vp?.min !== undefined) visParams.min = vp.min;
    if (vp?.max !== undefined) visParams.max = vp.max;
    if (palette.length > 0) visParams.palette = palette;

    const { urlFormat } = await promisifyGetMap(image, visParams);
    return NextResponse.json({ tileUrl: urlFormat });
  } catch (err) {
    const msg = (err as Error).message ?? String(err);
    console.error("[/api/gee/tile] error:", msg);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
