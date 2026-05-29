// Croqui PNG builder. Composes a single PNG with logo + title + map + stats
// onto a 2D canvas, then triggers a download. Replaces the older jsPDF flow
// (which produced an unstable 200+ page output) and yields a ~500 KB–2 MB file.

import html2canvas from "html2canvas";
import type { PolygonResults } from "@/types";
import { captureMapToCanvas } from "@/lib/mapInstance";

const OUT_W = 2200;
const OUT_H = 1280;
const HEADER_H = 110;
const FOOTER_H = 36;
const MAP_RATIO = 0.62;
const PAD = 24;

interface ExportOpts {
  results: PolygonResults;
  statsElement: HTMLElement;
}

export async function exportCroquiPng({
  results,
  statsElement,
}: ExportOpts): Promise<void> {
  // ─── 1. Build the assets we'll draw onto the output canvas ───────────────
  // The map canvas is WebGL and MapLibre 5 doesn't honour `preserveDrawingBuffer`,
  // so we capture inside a render frame via captureMapToCanvas — see lib/mapInstance.
  const [mapCanvas2D, statsCanvas, logoImg] = await Promise.all([
    captureMapToCanvas(),
    html2canvas(statsElement, {
      backgroundColor: "#ffffff",
      scale: 2,
      logging: false,
      useCORS: true,
    }),
    loadImage("/logo-observatorio.png").catch(() => null),
  ]);

  // ─── 2. Compose ──────────────────────────────────────────────────────────
  const out = document.createElement("canvas");
  out.width = OUT_W;
  out.height = OUT_H;
  const ctx = out.getContext("2d");
  if (!ctx) throw new Error("2D canvas context unavailable");

  // Background
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, OUT_W, OUT_H);

  drawHeader(ctx, logoImg);
  drawSeparator(ctx, PAD, HEADER_H, OUT_W - PAD, HEADER_H);

  const bodyTop = HEADER_H + PAD;
  const bodyBottom = OUT_H - FOOTER_H - PAD;
  const splitX = Math.round(OUT_W * MAP_RATIO);

  drawFittedImage(
    ctx,
    mapCanvas2D,
    PAD,
    bodyTop,
    splitX - PAD - 12,
    bodyBottom - bodyTop
  );
  // Frame around map
  ctx.strokeStyle = "#cfc9b8";
  ctx.lineWidth = 1;
  ctx.strokeRect(PAD, bodyTop, splitX - PAD - 12, bodyBottom - bodyTop);

  drawFittedImage(
    ctx,
    statsCanvas,
    splitX + 12,
    bodyTop,
    OUT_W - PAD - (splitX + 12),
    bodyBottom - bodyTop
  );

  drawFooter(ctx, results);

  // ─── 3. Download ─────────────────────────────────────────────────────────
  const stamp = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 13);
  const dataUrl = out.toDataURL("image/png");
  const link = document.createElement("a");
  link.href = dataUrl;
  link.download = `croqui-${stamp}.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

// ─── Drawing helpers ────────────────────────────────────────────────────────

function drawHeader(
  ctx: CanvasRenderingContext2D,
  logo: HTMLImageElement | null
): void {
  // Logo on the left
  if (logo) {
    const logoH = 70;
    const logoW = logo.naturalWidth * (logoH / logo.naturalHeight);
    ctx.drawImage(logo, PAD, (HEADER_H - logoH) / 2, logoW, logoH);
  }

  // Title centred
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#2a2a26";
  ctx.font = '600 28px "DM Sans", system-ui, sans-serif';
  ctx.fillText("Croqui de Análise", OUT_W / 2, HEADER_H / 2 - 12);

  ctx.fillStyle = "#6b6b62";
  ctx.font = '400 14px "DM Sans", system-ui, sans-serif';
  ctx.fillText(
    "Observatório da Caatinga e Desertificação",
    OUT_W / 2,
    HEADER_H / 2 + 14
  );

  // Date on the right
  ctx.textAlign = "right";
  ctx.fillStyle = "#6b6b62";
  ctx.font = '500 12px "DM Sans", system-ui, sans-serif';
  ctx.fillText(
    `Gerado em ${new Date().toLocaleString("pt-BR")}`,
    OUT_W - PAD,
    HEADER_H / 2
  );
}

function drawFooter(
  ctx: CanvasRenderingContext2D,
  results: PolygonResults
): void {
  const y = OUT_H - FOOTER_H / 2;
  drawSeparator(ctx, PAD, OUT_H - FOOTER_H, OUT_W - PAD, OUT_H - FOOTER_H);

  ctx.fillStyle = "#787870";
  ctx.font = '500 12px "DM Sans", system-ui, sans-serif';
  ctx.textBaseline = "middle";

  const haFmt = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
  const summary =
    `Área: ${haFmt.format(Math.round(results.geometry.areaHa))} ha` +
    ` · Perímetro: ${results.geometry.perimeterKm.toFixed(2)} km` +
    ` · Vértices: ${results.geometry.vertexCount}` +
    ` · Municípios cruzados: ${results.overlay.length}`;
  ctx.textAlign = "left";
  ctx.fillText(summary, PAD, y);

  ctx.textAlign = "right";
  ctx.fillText("OpenStreetMap · Carto · IDT Caatinga 2021", OUT_W - PAD, y);
}

function drawSeparator(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): void {
  ctx.strokeStyle = "#e5e1d5";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function drawFittedImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | HTMLCanvasElement,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  const iw = "naturalWidth" in img ? img.naturalWidth : img.width;
  const ih = "naturalHeight" in img ? img.naturalHeight : img.height;
  const ratio = iw / ih;
  let drawW = w;
  let drawH = w / ratio;
  if (drawH > h) {
    drawH = h;
    drawW = h * ratio;
  }
  const dx = x + (w - drawW) / 2;
  const dy = y + (h - drawH) / 2;
  ctx.drawImage(img, dx, dy, drawW, drawH);
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load image: ${src}`));
    img.src = src;
  });
}
