import { toLocal } from "@/studio/geometry";
import { fontShorthand, requestFont } from "@/studio/fonts";
import { getImage, paintedSource } from "@/studio/images";
import type { ChildLayer, DesignDoc, GroupLayer, Layer, Point, ShapeLayer, Size, TextLayer } from "@/studio/types";

/** editor: draw on-canvas helpers (e.g. the outline of an empty block) that never reach exports. */
type PaintOpts = { hideGlyphs?: string | null; editor?: boolean };

export type GroupItem = { layer: ChildLayer; x: number; y: number; size: Size };

const EMPTY_GROUP: Size = { w: 320, h: 180 };

let scratch: CanvasRenderingContext2D | null = null;

function context(): CanvasRenderingContext2D | null {
  if (typeof document === "undefined") return null;
  if (!scratch) {
    const canvas = document.createElement("canvas");
    scratch = canvas.getContext("2d");
  }
  return scratch;
}

function setFont(ctx: CanvasRenderingContext2D, layer: TextLayer) {
  requestFont(layer.font, layer.weight);
  ctx.font = fontShorthand(layer.font, layer.weight, layer.size);
  ctx.letterSpacing = `${layer.letterSpacing}px`;
}

type Line = { text: string; dir: CanvasDirection };

/** Room kept for a bullet or number. */
function markerWidth(layer: TextLayer): number {
  return layer.marker ? layer.size * (layer.marker.text.length > 1 || /[\d\u06F0-\u06F9]/.test(layer.marker.text) ? 1.2 : 0.75) : 0;
}

function textLines(ctx: CanvasRenderingContext2D, layer: TextLayer): Line[] {
  const raw = layer.text.length ? layer.text.split("\n") : [""];
  const limit = layer.maxWidth - markerWidth(layer);
  const lines: Line[] = [];
  for (const paragraph of raw) {
    const dir = layer.dir ?? paragraphDirection(paragraph);
    if (!layer.fixedWidth) {
      lines.push({ text: paragraph, dir });
      continue;
    }
    const words = paragraph.split(" ");
    let line = "";
    for (const word of words) {
      const trial = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(trial).width > limit) {
        lines.push({ text: line, dir });
        line = word;
      } else {
        line = trial;
      }
    }
    lines.push({ text: line, dir });
  }
  return lines;
}

export function groupLayout(group: GroupLayer): { size: Size; items: GroupItem[] } {
  const visible = group.children.filter((child) => !child.hidden);
  if (visible.length === 0) return { size: { ...EMPTY_GROUP }, items: [] };
  const row = group.direction === "row";
  const sizes = visible.map((child) => measure(child));
  const gap = Math.max(0, group.gap);
  const pad = Math.max(0, group.padding);
  const main = sizes.reduce((sum, size) => sum + (row ? size.w : size.h), 0) + gap * (visible.length - 1);
  const cross = Math.max(0, ...sizes.map((size) => (row ? size.h : size.w)));
  const innerW = row ? main : cross;
  const innerH = row ? cross : main;
  let cursor = -main / 2;
  const items = visible.map((layer, index) => {
    const size = sizes[index]!;
    const along = row ? size.w : size.h;
    const center = cursor + along / 2;
    cursor += along + gap;
    const space = row ? innerH : innerW;
    const extent = row ? size.h : size.w;
    const offset = group.align === "start" ? -space / 2 + extent / 2 : group.align === "end" ? space / 2 - extent / 2 : 0;
    return { layer, x: row ? center : offset, y: row ? offset : center, size };
  });
  return { size: { w: innerW + pad * 2, h: innerH + pad * 2 }, items };
}

export function measure(layer: Layer): Size {
  if (layer.type === "group") return groupLayout(layer).size;
  if (layer.type === "image") {
    if (layer.height) return { w: layer.width, h: layer.height };
    const image = layer.src ? getImage(layer.src) : null;
    const ratio = image && image.naturalWidth ? image.naturalHeight / image.naturalWidth : 1;
    return { w: layer.width, h: Math.max(8, layer.width * ratio) };
  }
  if (layer.type === "shape") return { w: Math.max(2, layer.width), h: Math.max(2, layer.height) };
  const ctx = context();
  if (!ctx) return { w: Math.max(layer.maxWidth, 160), h: layer.size * layer.lineHeight + layer.padY * 2 };
  setFont(ctx, layer);
  const lines = textLines(ctx, layer);
  const longest = Math.max(8, ...lines.map((line) => ctx.measureText(line.text).width + markerWidth(layer)));
  const inner = Math.max(layer.fixedWidth ? layer.maxWidth : longest, 32);
  const width = inner + layer.padX * 2;
  const height = lines.length * layer.size * layer.lineHeight + layer.padY * 2;
  return { w: width, h: Math.max(layer.size, height) };
}

export function hitTest(doc: DesignDoc, point: Point, slop = 0): Layer | null {
  // What lies beside the design is drawn over it, so it is also found first.
  const order = [...doc.layers.filter((layer) => !layer.loose), ...doc.layers.filter((layer) => layer.loose)];
  for (let index = order.length - 1; index >= 0; index -= 1) {
    const layer = order[index];
    if (!layer || layer.hidden || layer.locked) continue;
    const size = measure(layer);
    const local = toLocal(layer, point);
    if (Math.abs(local.x) <= size.w / 2 + slop && Math.abs(local.y) <= size.h / 2 + slop) return layer;
  }
  return null;
}

function roundPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, radius: number) {
  const r = Math.max(0, Math.min(radius, Math.abs(w) / 2, Math.abs(h) / 2));
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function setShadow(ctx: CanvasRenderingContext2D) {
  ctx.shadowColor = "rgba(0, 0, 0, 0.38)";
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 10;
  ctx.shadowOffsetX = 0;
}

function clearShadow(ctx: CanvasRenderingContext2D) {
  ctx.shadowColor = "transparent";
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
}

function paintBackground(ctx: CanvasRenderingContext2D, doc: DesignDoc) {
  const { background: bg, width, height } = doc;
  if (bg.kind === "blend") {
    const angle = (bg.angle * Math.PI) / 180;
    const cx = width / 2;
    const cy = height / 2;
    const len = Math.hypot(width, height) / 2;
    const gradient = ctx.createLinearGradient(
      cx - Math.sin(angle) * len,
      cy - Math.cos(angle) * len,
      cx + Math.sin(angle) * len,
      cy + Math.cos(angle) * len,
    );
    gradient.addColorStop(0, bg.color);
    gradient.addColorStop(1, bg.color2);
    ctx.fillStyle = gradient;
  } else {
    ctx.fillStyle = bg.color;
  }
  ctx.fillRect(0, 0, width, height);
  if (!bg.image) return;
  const image = getImage(bg.image);
  if (image && image.complete && image.naturalWidth) {
    const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
    const dw = image.naturalWidth * scale;
    const dh = image.naturalHeight * scale;
    ctx.drawImage(image, (width - dw) / 2, (height - dh) / 2, dw, dh);
  }
  if (bg.dim > 0) {
    ctx.fillStyle = `rgba(12, 12, 14, ${bg.dim})`;
    ctx.fillRect(0, 0, width, height);
  }
}

function paintShape(ctx: CanvasRenderingContext2D, layer: ShapeLayer) {
  const w = layer.width;
  const h = layer.height;
  const trace = () => {
    if (layer.shape === "ellipse") {
      ctx.beginPath();
      ctx.ellipse(0, 0, Math.max(1, w / 2), Math.max(1, h / 2), 0, 0, Math.PI * 2);
      return;
    }
    const radius = layer.shape === "line" ? h / 2 : layer.radius;
    roundPath(ctx, -w / 2, -h / 2, w, h, radius);
  };
  if (layer.shadow) setShadow(ctx);
  if (layer.fill) {
    trace();
    ctx.fillStyle = layer.fill;
    ctx.fill();
    clearShadow(ctx);
  }
  if (layer.strokeWidth > 0) {
    trace();
    ctx.lineWidth = layer.strokeWidth;
    ctx.strokeStyle = layer.stroke;
    ctx.stroke();
  }
}

/** Direction of a paragraph from its first strong character, so Persian punctuation lands on the right side. */
function paragraphDirection(text: string): CanvasDirection {
  const strong = text.match(/[A-Za-z\u00C0-\u024F\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/);
  return strong && /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/.test(strong[0]) ? "rtl" : "ltr";
}

function paintText(ctx: CanvasRenderingContext2D, layer: TextLayer, hideGlyphs: boolean) {
  setFont(ctx, layer);
  const lines = textLines(ctx, layer);
  const size = measure(layer);
  if (layer.bg) {
    if (layer.shadow) setShadow(ctx);
    roundPath(ctx, -size.w / 2, -size.h / 2, size.w, size.h, layer.radius);
    ctx.fillStyle = layer.bg;
    ctx.fill();
    clearShadow(ctx);
  }
  if (hideGlyphs) return;
  if (layer.shadow && !layer.bg) setShadow(ctx);
  ctx.fillStyle = layer.color;
  ctx.textBaseline = "middle";
  ctx.textAlign = layer.align;
  const innerH = lines.length * layer.size * layer.lineHeight;
  const edge = size.w / 2 - layer.padX;
  const anchor = layer.align === "left" ? -edge : layer.align === "right" ? edge - markerWidth(layer) : 0;
  const shift = (layer.shiftY ?? 0) * layer.size;
  if (layer.marker && layer.align === "right") {
    ctx.save();
    ctx.direction = "rtl";
    ctx.fillStyle = layer.marker.color;
    ctx.fillText(layer.marker.text, edge, -innerH / 2 + 0.5 * layer.size * layer.lineHeight + shift);
    ctx.restore();
  }
  lines.forEach(({ text: line, dir }, index) => {
    ctx.direction = dir;
    const y = -innerH / 2 + (index + 0.5) * layer.size * layer.lineHeight + shift;
    if (layer.strokeWidth > 0) {
      ctx.lineWidth = layer.strokeWidth * 2;
      ctx.strokeStyle = layer.stroke;
      ctx.lineJoin = "round";
      ctx.strokeText(line, anchor, y);
      clearShadow(ctx);
    }
    ctx.fillText(line, anchor, y);
  });
}

function paintImage(ctx: CanvasRenderingContext2D, layer: Extract<Layer, { type: "image" }>) {
  const size = measure(layer);
  const image = getImage(paintedSource(layer));
  if (layer.shadow) setShadow(ctx);
  ctx.save();
  if (layer.radius > 0 || layer.height) {
    roundPath(ctx, -size.w / 2, -size.h / 2, size.w, size.h, layer.radius);
    ctx.clip();
  }
  if (image && image.complete && image.naturalWidth) {
    // In a frame the picture covers it; otherwise the size already has the picture's shape.
    const scale = layer.height ? Math.max(size.w / image.naturalWidth, size.h / image.naturalHeight) : 0;
    const w = scale ? image.naturalWidth * scale : size.w;
    const h = scale ? image.naturalHeight * scale : size.h;
    ctx.drawImage(image, -w / 2, -h / 2, w, h);
  } else {
    ctx.fillStyle = "#2a2b32";
    ctx.fillRect(-size.w / 2, -size.h / 2, size.w, size.h);
  }
  ctx.restore();
}

function paintChild(ctx: CanvasRenderingContext2D, layer: ChildLayer, opts: PaintOpts) {
  if (layer.type === "text") paintText(ctx, layer, opts.hideGlyphs === layer.id);
  else if (layer.type === "shape") paintShape(ctx, layer);
  else paintImage(ctx, layer);
}

function paintGroup(ctx: CanvasRenderingContext2D, group: GroupLayer, opts: PaintOpts) {
  const { size, items } = groupLayout(group);
  if (group.fill) {
    if (group.shadow) setShadow(ctx);
    roundPath(ctx, -size.w / 2, -size.h / 2, size.w, size.h, group.radius);
    ctx.fillStyle = group.fill;
    ctx.fill();
    clearShadow(ctx);
  }
  if ((group.strokeWidth ?? 0) > 0) {
    roundPath(ctx, -size.w / 2, -size.h / 2, size.w, size.h, group.radius);
    ctx.lineWidth = group.strokeWidth ?? 0;
    ctx.strokeStyle = group.stroke ?? "#f4f4f5";
    ctx.stroke();
  }
  if (opts.editor && items.length === 0) {
    ctx.save();
    roundPath(ctx, -size.w / 2, -size.h / 2, size.w, size.h, Math.max(12, group.radius));
    ctx.setLineDash([14, 10]);
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(142, 180, 255, 0.75)";
    ctx.stroke();
    ctx.restore();
  }
  const parentAlpha = ctx.globalAlpha;
  for (const item of items) {
    ctx.save();
    ctx.translate(item.x, item.y);
    ctx.rotate(item.layer.rotation);
    ctx.globalAlpha = parentAlpha * Math.min(1, Math.max(0, item.layer.opacity));
    paintChild(ctx, item.layer, opts);
    ctx.restore();
  }
}

function paintLayer(ctx: CanvasRenderingContext2D, layer: Layer, opts: PaintOpts) {
  if (layer.hidden) return;
  ctx.save();
  ctx.translate(layer.x, layer.y);
  ctx.rotate(layer.rotation);
  ctx.globalAlpha = Math.min(1, Math.max(0, layer.opacity));
  if (layer.type === "group") paintGroup(ctx, layer, opts);
  else paintChild(ctx, layer, opts);
  ctx.restore();
}

export function renderDocument(ctx: CanvasRenderingContext2D, doc: DesignDoc, opts: PaintOpts = {}) {
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.beginPath();
  ctx.rect(0, 0, doc.width, doc.height);
  ctx.clip();
  paintBackground(ctx, doc);
  for (const layer of doc.layers) if (!layer.loose) paintLayer(ctx, layer, opts);
  ctx.restore();
}

/** Draws what lies beside the design, for the editor only. */
export function renderLoose(ctx: CanvasRenderingContext2D, doc: DesignDoc, opts: PaintOpts = {}) {
  for (const layer of doc.layers) if (layer.loose) paintLayer(ctx, layer, opts);
}

export function renderThumb(doc: DesignDoc, maxWidth = 360): string {
  const scale = maxWidth / doc.width;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(doc.width * scale));
  canvas.height = Math.max(1, Math.round(doc.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  renderDocument(ctx, doc);
  return canvas.toDataURL("image/jpeg", 0.74);
}

/** Every font face a design uses (so it can be loaded before export or thumbnails). */
export function fontFaces(doc: DesignDoc): { font: string; weight: number }[] {
  const faces: { font: string; weight: number }[] = [];
  const visit = (layer: Layer) => {
    if (layer.type === "text") faces.push({ font: layer.font, weight: layer.weight });
    else if (layer.type === "group") layer.children.forEach(visit);
  };
  doc.layers.forEach(visit);
  return faces;
}
