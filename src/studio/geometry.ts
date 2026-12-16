import type { HandleId, Layer, Point, Size } from "@/studio/types";

export type Guide = { axis: "x" | "y"; at: number };
export type View = { zoom: number; panX: number; panY: number };
export type Viewport = { w: number; h: number };

export function toLocal(layer: Layer, point: Point): Point {
  const dx = point.x - layer.x;
  const dy = point.y - layer.y;
  const c = Math.cos(-layer.rotation);
  const s = Math.sin(-layer.rotation);
  return { x: dx * c - dy * s, y: dx * s + dy * c };
}

export function toWorld(layer: Layer, local: Point): Point {
  const c = Math.cos(layer.rotation);
  const s = Math.sin(layer.rotation);
  return {
    x: layer.x + local.x * c - local.y * s,
    y: layer.y + local.x * s + local.y * c,
  };
}

export function artboardOrigin(view: View, doc: { width: number; height: number }, viewport: Viewport) {
  return {
    x: viewport.w / 2 + view.panX - (doc.width * view.zoom) / 2,
    y: viewport.h / 2 + view.panY - (doc.height * view.zoom) / 2,
  };
}

export function screenToDoc(screen: Point, view: View, doc: { width: number; height: number }, viewport: Viewport): Point {
  const origin = artboardOrigin(view, doc, viewport);
  return {
    x: (screen.x - origin.x) / view.zoom,
    y: (screen.y - origin.y) / view.zoom,
  };
}

export function docToScreen(point: Point, view: View, doc: { width: number; height: number }, viewport: Viewport): Point {
  const origin = artboardOrigin(view, doc, viewport);
  return {
    x: origin.x + point.x * view.zoom,
    y: origin.y + point.y * view.zoom,
  };
}

export function clampZoom(zoom: number): number {
  return Math.min(8, Math.max(0.05, zoom));
}

export function fitZoom(viewport: Viewport, doc: { width: number; height: number }): number {
  const pad = viewport.w < 720 ? 36 : 72;
  const zx = (viewport.w - pad) / doc.width;
  const zy = (viewport.h - pad) / doc.height;
  return clampZoom(Math.min(zx, zy));
}

export function clampPan(
  view: View,
  doc: { width: number; height: number },
  viewport: Viewport,
  bounds: { x: number; y: number; w: number; h: number } = { x: 0, y: 0, w: doc.width, h: doc.height },
): View {
  const margin = 72;
  // Where the left and top edges of `bounds` are when nothing is panned.
  const homeLeft = viewport.w / 2 + (bounds.x - doc.width / 2) * view.zoom;
  const homeTop = viewport.h / 2 + (bounds.y - doc.height / 2) * view.zoom;
  let left = homeLeft + view.panX;
  let top = homeTop + view.panY;
  const minLeft = margin - bounds.w * view.zoom;
  const maxLeft = viewport.w - margin;
  const minTop = margin - bounds.h * view.zoom;
  const maxTop = viewport.h - margin;
  left = Math.min(maxLeft, Math.max(minLeft, left));
  top = Math.min(maxTop, Math.max(minTop, top));
  return {
    zoom: view.zoom,
    panX: left - homeLeft,
    panY: top - homeTop,
  };
}

/** The view that shows all of `bounds`, as large as possible. */
export function fitBounds(
  viewport: Viewport,
  doc: { width: number; height: number },
  bounds: { x: number; y: number; w: number; h: number },
): View {
  const zoom = fitZoom(viewport, { width: bounds.w, height: bounds.h });
  return {
    zoom,
    panX: -(bounds.x + bounds.w / 2 - doc.width / 2) * zoom,
    panY: -(bounds.y + bounds.h / 2 - doc.height / 2) * zoom,
  };
}

export function handlesFor(layer: Layer, size: Size, zoom: number): HandleId[] {
  if (layer.type === "group") return ["rotate"];
  const ids: HandleId[] = ["nw", "ne", "se", "sw", "rotate"];
  if (layer.type === "image") return ids;
  if (size.w * zoom > 64) ids.push("e", "w");
  if (layer.type === "shape" && size.h * zoom > 64) ids.push("n", "s");
  return ids;
}

export function handleLocal(id: HandleId, size: Size, zoom: number): Point {
  const { w, h } = size;
  const lift = 28 / zoom;
  switch (id) {
    case "nw":
      return { x: -w / 2, y: -h / 2 };
    case "ne":
      return { x: w / 2, y: -h / 2 };
    case "se":
      return { x: w / 2, y: h / 2 };
    case "sw":
      return { x: -w / 2, y: h / 2 };
    case "n":
      return { x: 0, y: -h / 2 };
    case "s":
      return { x: 0, y: h / 2 };
    case "e":
      return { x: w / 2, y: 0 };
    case "w":
      return { x: -w / 2, y: 0 };
    case "rotate":
      return { x: 0, y: -h / 2 - lift };
  }
}

type SnapBox = { x: number; y: number; w: number; h: number };

export function snapPosition(
  x: number,
  y: number,
  size: Size,
  doc: { width: number; height: number },
  others: SnapBox[],
  threshold: number,
): { x: number; y: number; guides: Guide[] } {
  const xTargets = [0, doc.width / 2, doc.width];
  const yTargets = [0, doc.height / 2, doc.height];
  for (const box of others) {
    xTargets.push(box.x - box.w / 2, box.x, box.x + box.w / 2);
    yTargets.push(box.y - box.h / 2, box.y, box.y + box.h / 2);
  }
  const sx = snapAxis(x, size.w / 2, xTargets, threshold);
  const sy = snapAxis(y, size.h / 2, yTargets, threshold);
  const guides: Guide[] = [];
  if (sx.guide != null) guides.push({ axis: "x", at: sx.guide });
  if (sy.guide != null) guides.push({ axis: "y", at: sy.guide });
  return { x: sx.center, y: sy.center, guides };
}

function snapAxis(center: number, half: number, targets: number[], threshold: number) {
  const edges = [center - half, center, center + half];
  let best = threshold;
  let shift = 0;
  let guide: number | null = null;
  for (const target of targets) {
    for (const edge of edges) {
      const delta = target - edge;
      const distance = Math.abs(delta);
      if (distance <= best) {
        best = distance;
        shift = delta;
        guide = target;
      }
    }
  }
  return { center: center + shift, guide };
}

export function normalizeDegrees(radians: number): number {
  const degrees = (radians * 180) / Math.PI;
  const wrapped = (((degrees + 180) % 360) + 360) % 360 - 180;
  return Math.round(wrapped);
}

export function degreesToRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

export function snapRotation(radians: number): number {
  const degrees = (radians * 180) / Math.PI;
  const snapped = Math.round(degrees / 45) * 45;
  if (Math.abs(degrees - snapped) <= 4) return (snapped * Math.PI) / 180;
  return radians;
}
