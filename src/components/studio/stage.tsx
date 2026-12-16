import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Maximize, Minus, Plus } from "lucide-react";
import {
  artboardOrigin,
  clampPan,
  clampZoom,
  docToScreen,
  fitBounds,
  fitZoom,
  handleLocal,
  handlesFor,
  screenToDoc,
  snapPosition,
  snapRotation,
  toLocal,
  toWorld,
  type Guide,
  type View,
  type Viewport,
} from "@/studio/geometry";
import { contentBounds, isOverDesign, looseLayers, placeInside, tuckBehind, type Bounds } from "@/studio/board";
import { fontStack } from "@/studio/fonts";
import { readImageFile } from "@/studio/images";
import { useColorSampler } from "@/components/studio/color-sampler";
import { LayersCorner } from "@/components/studio/layers-corner";
import { AiImageStage } from "@/features/ai-image";
import { LayerMenu } from "@/components/studio/layer-menu";
import { onAssets } from "@/studio/images";
import { groupLayout, hitTest, measure, renderDocument, renderLoose } from "@/studio/render";
import { childWorld, findLayer, patchLayer, useStudio } from "@/studio/store";
import type { DesignDoc, GroupLayer, HandleId, Layer, Point } from "@/studio/types";

type Drag =
  | { kind: "move"; id: string; startDoc: Point; origin: Point; moved: boolean; drill: boolean; wasLoose: boolean }
  | {
      kind: "resize";
      id: string;
      handle: HandleId;
      startDist: number;
      startSize: number;
      startW: number;
      startH: number;
      moved: boolean;
    }
  | { kind: "rotate"; id: string; startAngle: number; startRot: number; moved: boolean }
  | { kind: "pan"; sx: number; sy: number; panX: number; panY: number }
  | { kind: "pinch"; span: number; zoom: number; anchor: Point };

const CORNERS = new Set<HandleId>(["nw", "ne", "se", "sw"]);

/** The item of a block under a canvas point, if any. */
function childAt(group: GroupLayer, point: Point): string | null {
  const local = toLocal(group, point);
  const items = groupLayout(group).items;
  for (let index = items.length - 1; index >= 0; index -= 1) {
    const item = items[index]!;
    if (item.layer.locked) continue;
    if (Math.abs(local.x - item.x) <= item.size.w / 2 && Math.abs(local.y - item.y) <= item.size.h / 2) return item.layer.id;
  }
  return null;
}

function cssVar(name: string, fallback: string) {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}

export function Stage() {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const viewRef = useRef<View>({ zoom: 0.2, panX: 0, panY: 0 });
  /** What the view keeps fitting as the stage changes size; null once it was moved by hand. */
  const fitted = useRef<"design" | "all" | null>("design");
  /** The place of a picture that is still being made, so fitting everything includes it. */
  const pending = useRef<Bounds | null>(null);
  const guidesRef = useRef<Guide[]>([]);
  const dragRef = useRef<Drag | null>(null);
  const pointers = useRef(new Map<number, Point>());
  const space = useRef(false);
  const typing = useRef(false);
  const [view, setViewState] = useState<View>(viewRef.current);
  const doc = useStudio((state) => state.doc);
  const selectedId = useStudio((state) => state.selectedId);
  const sampler = useColorSampler();
  const editing = useStudio((state) => state.editing);
  const fontsEpoch = useStudio((state) => state.fontsEpoch);
  const drawRef = useRef<() => void>(() => {});
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const [zoomShown, setZoomShown] = useState(false);
  const zoomTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastLongPress = useRef(0);

  function cancelPress() {
    if (pressTimer.current) clearTimeout(pressTimer.current);
    pressTimer.current = null;
  }

  /** Which layer a long-press / right-click at this canvas point is about (an item inside a block wins). */
  function menuTarget(point: Point): string | null {
    const current = useStudio.getState().doc;
    if (!current) return null;
    const hit = hitTest(current, point, 6 / viewRef.current.zoom);
    if (!hit) return null;
    return hit.type === "group" ? childAt(hit, point) ?? hit.id : hit.id;
  }

  function openMenu(id: string, screen: Point) {
    cancelPress();
    dragRef.current = null;
    guidesRef.current = [];
    useStudio.getState().select(id);
    setMenu({ id, x: screen.x, y: screen.y });
  }

  function setView(next: View) {
    viewRef.current = next;
    setViewState(next);
  }

  function viewport(): Viewport {
    const host = hostRef.current;
    return { w: host?.clientWidth ?? 1, h: host?.clientHeight ?? 1 };
  }

  function screenFromEvent(event: { clientX: number; clientY: number }): Point {
    const rect = hostRef.current?.getBoundingClientRect();
    return { x: event.clientX - (rect?.left ?? 0), y: event.clientY - (rect?.top ?? 0) };
  }

  function pickHandle(screen: Point): HandleId | null {
    const current = useStudio.getState();
    if (!current.doc || !current.selectedId || current.editing) return null;
    const layer = current.doc.layers.find((item) => item.id === current.selectedId);
    if (!layer || layer.hidden || layer.locked) return null;
    const size = measure(layer);
    const zoom = viewRef.current.zoom;
    const vp = viewport();
    let best: HandleId | null = null;
    let bestDistance = 18;
    for (const handle of handlesFor(layer, size, zoom)) {
      const world = toWorld(layer, handleLocal(handle, size, zoom));
      const point = docToScreen(world, viewRef.current, current.doc, vp);
      const distance = Math.hypot(point.x - screen.x, point.y - screen.y);
      if (distance <= bestDistance) {
        best = handle;
        bestDistance = distance;
      }
    }
    return best;
  }

  function cursorFor(screen: Point): string {
    if (space.current) return "grab";
    const handle = pickHandle(screen);
    if (handle === "rotate") return "crosshair";
    if (handle === "n" || handle === "s") return "ns-resize";
    if (handle === "e" || handle === "w") return "ew-resize";
    if (handle === "nw" || handle === "se") return "nwse-resize";
    if (handle === "ne" || handle === "sw") return "nesw-resize";
    const current = useStudio.getState().doc;
    if (!current) return "default";
    const hit = hitTest(current, screenToDoc(screen, viewRef.current, current, viewport()), 6 / viewRef.current.zoom);
    return hit ? "move" : "default";
  }

  function placeTextarea() {
    const field = textRef.current;
    const current = useStudio.getState();
    if (!field || !current.doc || !current.selectedId || !current.editing) return;
    const layer = current.doc.layers.find((item) => item.id === current.selectedId);
    if (!layer || layer.type !== "text") return;
    const size = measure(layer);
    const center = docToScreen({ x: layer.x, y: layer.y }, viewRef.current, current.doc, viewport());
    const zoom = viewRef.current.zoom;
    field.style.left = `${center.x}px`;
    field.style.top = `${center.y}px`;
    field.style.width = `${Math.max(48, size.w * zoom)}px`;
    field.style.height = `${Math.max(24, size.h * zoom)}px`;
    field.style.transform = `translate(-50%, -50%) rotate(${layer.rotation}rad)`;
    field.style.fontFamily = fontStack(layer.font);
    field.style.fontWeight = String(layer.weight);
    field.style.fontSize = `${layer.size * zoom}px`;
    field.style.lineHeight = String(layer.lineHeight);
    field.style.letterSpacing = `${layer.letterSpacing * zoom}px`;
    field.style.textAlign = layer.align;
    field.style.color = layer.color;
    field.style.padding = `${layer.padY * zoom}px ${layer.padX * zoom}px`;
    field.style.caretColor = layer.color;
  }

  function draw() {
    const canvas = canvasRef.current;
    const host = hostRef.current;
    const current = useStudio.getState().doc;
    if (!canvas || !host || !current) return;
    const width = host.clientWidth;
    const height = host.clientHeight;
    if (width < 2 || height < 2) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const bitmapW = Math.round(width * dpr);
    const bitmapH = Math.round(height * dpr);
    if (canvas.width !== bitmapW || canvas.height !== bitmapH) {
      canvas.width = bitmapW;
      canvas.height = bitmapH;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const active = viewRef.current;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = cssVar("--color-stage", "#090a0c");
    ctx.fillRect(0, 0, width, height);
    const origin = artboardOrigin(active, current, { w: width, h: height });
    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.45)";
    ctx.shadowBlur = 28;
    ctx.fillStyle = current.background.color;
    ctx.fillRect(origin.x, origin.y, current.width * active.zoom, current.height * active.zoom);
    ctx.restore();
    ctx.save();
    ctx.translate(origin.x, origin.y);
    ctx.scale(active.zoom, active.zoom);
    const editingId = useStudio.getState().editing ? useStudio.getState().selectedId : null;
    renderDocument(ctx, current, { hideGlyphs: editingId, editor: true });
    renderLoose(ctx, current, { hideGlyphs: editingId, editor: true });
    if (!sampler.active) paintSelection(ctx);
    ctx.restore();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.1)";
    ctx.lineWidth = 1;
    ctx.strokeRect(origin.x + 0.5, origin.y + 0.5, current.width * active.zoom - 1, current.height * active.zoom - 1);
    ctx.save();
    ctx.strokeStyle = cssVar("--color-accent", "#8eb4ff");
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    for (const guide of guidesRef.current) {
      ctx.beginPath();
      if (guide.axis === "x") {
        const x = origin.x + guide.at * active.zoom;
        ctx.moveTo(x, origin.y);
        ctx.lineTo(x, origin.y + current.height * active.zoom);
      } else {
        const y = origin.y + guide.at * active.zoom;
        ctx.moveTo(origin.x, y);
        ctx.lineTo(origin.x + current.width * active.zoom, y);
      }
      ctx.stroke();
    }
    ctx.restore();
    placeTextarea();
  }

  function paintSelection(ctx: CanvasRenderingContext2D) {
    const current = useStudio.getState();
    if (!current.doc || !current.selectedId) return;
    const found = findLayer(current.doc, current.selectedId);
    if (found?.parent) {
      paintChildSelection(ctx, found.parent, found.layer.id);
      return;
    }
    const layer = found?.layer;
    if (!layer || layer.hidden) return;
    const size = measure(layer);
    const zoom = viewRef.current.zoom;
    ctx.save();
    ctx.translate(layer.x, layer.y);
    ctx.rotate(layer.rotation);
    ctx.strokeStyle = cssVar("--color-accent", "#8eb4ff");
    ctx.lineWidth = 1.5 / zoom;
    ctx.strokeRect(-size.w / 2, -size.h / 2, size.w, size.h);
    if (!current.editing) {
      const lift = 28 / zoom;
      ctx.beginPath();
      ctx.moveTo(0, -size.h / 2);
      ctx.lineTo(0, -size.h / 2 - lift);
      ctx.stroke();
      const half = 4 / zoom;
      for (const handle of handlesFor(layer, size, zoom)) {
        const point = handleLocal(handle, size, zoom);
        if (handle === "rotate") {
          ctx.beginPath();
          ctx.arc(point.x, point.y, 5 / zoom, 0, Math.PI * 2);
          ctx.fillStyle = "#f4f4f5";
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.fillStyle = "#f4f4f5";
          ctx.fillRect(point.x - half, point.y - half, half * 2, half * 2);
          ctx.strokeRect(point.x - half, point.y - half, half * 2, half * 2);
        }
      }
    }
    ctx.restore();
  }

  function paintChildSelection(ctx: CanvasRenderingContext2D, group: GroupLayer, childId: string) {
    if (group.hidden) return;
    const zoom = viewRef.current.zoom;
    const accent = cssVar("--color-accent", "#8eb4ff");
    const outer = measure(group);
    ctx.save();
    ctx.translate(group.x, group.y);
    ctx.rotate(group.rotation);
    ctx.strokeStyle = accent;
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 1 / zoom;
    ctx.setLineDash([6 / zoom, 5 / zoom]);
    ctx.strokeRect(-outer.w / 2, -outer.h / 2, outer.w, outer.h);
    ctx.restore();
    const item = groupLayout(group).items.find((entry) => entry.layer.id === childId);
    const world = childWorld(group, childId);
    if (!item || !world) return;
    ctx.save();
    ctx.translate(world.x, world.y);
    ctx.rotate(world.rotation);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2 / zoom;
    ctx.strokeRect(-item.size.w / 2, -item.size.h / 2, item.size.w, item.size.h);
    ctx.restore();
  }

  drawRef.current = draw;

  useLayoutEffect(() => {
    const current = useStudio.getState().doc;
    const host = hostRef.current;
    if (!current || !host || host.clientWidth < 2) return;
    if (!fitted.current) return;
    setView({ zoom: fitZoom({ w: host.clientWidth, h: host.clientHeight }, current), panX: 0, panY: 0 });
  }, [doc?.id, doc?.width, doc?.height]);

  useLayoutEffect(() => {
    void fontsEpoch;
    draw();
  });

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const observer = new ResizeObserver(() => {
      const current = useStudio.getState().doc;
      const el = hostRef.current;
      if (!current || !el) return;
      const vp = { w: el.clientWidth, h: el.clientHeight };
      if (vp.w < 2 || vp.h < 2) return;
      if (fitted.current) setView(fittedView(fitted.current, current, vp));
      else setView(clampPan(viewRef.current, current, vp, contentBounds(current, measure)));
    });
    observer.observe(host);
    return () => observer.disconnect();
  }, []);

  const anyLoose = !!doc && looseLayers(doc).length > 0;
  // Only when the last loose layer goes or the first one comes, not on every render.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => settleView(), [anyLoose]);

  useEffect(() => onAssets(() => drawRef.current()), []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select")) return;
      if (event.code === "Space") {
        event.preventDefault();
        space.current = true;
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === "Space") space.current = false;
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, []);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const onWheel = (event: WheelEvent) => {
      if ((event.target as HTMLElement | null)?.tagName === "TEXTAREA") return;
      event.preventDefault();
      const current = useStudio.getState().doc;
      if (!current) return;
      const screen = screenFromEvent(event);
      const before = screenToDoc(screen, viewRef.current, current, viewport());
      const zoom = clampZoom(viewRef.current.zoom * Math.exp(-event.deltaY * 0.0014));
      const vp = viewport();
      fitted.current = null;
      setView(
        clampPan(
          {
            zoom,
            panX: screen.x - vp.w / 2 + (current.width * zoom) / 2 - before.x * zoom,
            panY: screen.y - vp.h / 2 + (current.height * zoom) / 2 - before.y * zoom,
          },
          current,
          vp,
          contentBounds(current, measure, pending.current),
        ),
      );
    };
    host.addEventListener("wheel", onWheel, { passive: false });
    return () => host.removeEventListener("wheel", onWheel);
  }, []);

  useEffect(() => {
    if (editing) textRef.current?.focus();
  }, [editing, selectedId]);

  function ensureGesture(drag: { moved: boolean }) {
    if (drag.moved) return;
    useStudio.getState().beginGesture();
    drag.moved = true;
  }

  function onPointerDown(event: React.PointerEvent<HTMLCanvasElement>) {
    if (event.button !== 0 && event.button !== 1) return;
    if (sampler.active && event.button === 0) {
      event.preventDefault();
      const canvas = event.currentTarget;
      const rect = canvas.getBoundingClientRect();
      const x = Math.floor((event.clientX - rect.left) * (canvas.width / rect.width));
      const y = Math.floor((event.clientY - rect.top) * (canvas.height / rect.height));
      try {
        const pixel = canvas.getContext("2d")?.getImageData(x, y, 1, 1).data;
        if (!pixel || pixel[3] === 0) return;
        const color = `#${[pixel[0], pixel[1], pixel[2]].map((channel) => channel!.toString(16).padStart(2, "0")).join("")}`;
        sampler.pick(color);
      } catch {
        useStudio.getState().showToast("Couldn’t sample that pixel.");
        sampler.cancel();
      }
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    const screen = screenFromEvent(event);
    pointers.current.set(event.pointerId, screen);
    if (pointers.current.size >= 2) {
      cancelPress();
      startPinch();
      return;
    }
    const current = useStudio.getState().doc;
    if (!current) return;
    const active = viewRef.current;
    if (event.button === 1 || space.current) {
      dragRef.current = { kind: "pan", sx: screen.x, sy: screen.y, panX: active.panX, panY: active.panY };
      return;
    }
    const handle = pickHandle(screen);
    const docPoint = screenToDoc(screen, active, current, viewport());
    if (handle) {
      const layer = current.layers.find((item) => item.id === useStudio.getState().selectedId);
      if (layer) {
        if (handle === "rotate") {
          dragRef.current = {
            kind: "rotate",
            id: layer.id,
            startAngle: Math.atan2(docPoint.y - layer.y, docPoint.x - layer.x),
            startRot: layer.rotation,
            moved: false,
          };
        } else {
          const size = measure(layer);
          dragRef.current = {
            kind: "resize",
            id: layer.id,
            handle,
            startDist: Math.max(8, Math.hypot(docPoint.x - layer.x, docPoint.y - layer.y)),
            startSize: layer.type === "text" ? layer.size : layer.type === "group" ? size.w : layer.width,
            startW: layer.type === "shape" ? layer.width : size.w,
            startH: layer.type === "shape" ? layer.height : size.h,
            moved: false,
          };
        }
        return;
      }
    }
    const hit = hitTest(current, docPoint, 6 / active.zoom);
    const before = useStudio.getState().selectedId;
    // A second tap on a block (or a tap on it while one of its items is selected) drills into the item.
    const drill =
      hit?.type === "group" &&
      (before === hit.id || hit.children.some((child) => child.id === before));
    if (!drill || before === hit?.id) useStudio.getState().select(hit ? hit.id : null);
    if (hit && !hit.locked) {
      dragRef.current = { kind: "move", id: hit.id, startDoc: docPoint, origin: { x: hit.x, y: hit.y }, moved: false, drill, wasLoose: !!hit.loose };
      if (event.pointerType !== "mouse") {
        cancelPress();
        pressTimer.current = setTimeout(() => {
          pressTimer.current = null;
          const drag = dragRef.current;
          if (!drag || drag.kind !== "move" || drag.moved || pointers.current.size !== 1) return;
          const target = menuTarget(docPoint);
          if (!target) return;
          lastLongPress.current = Date.now();
          if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") navigator.vibrate(12);
          openMenu(target, screen);
        }, 480);
      }
      return;
    }
    dragRef.current = { kind: "pan", sx: screen.x, sy: screen.y, panX: active.panX, panY: active.panY };
  }

  function onPointerMove(event: React.PointerEvent<HTMLCanvasElement>) {
    const screen = screenFromEvent(event);
    if (pointers.current.has(event.pointerId)) pointers.current.set(event.pointerId, screen);
    if (pointers.current.size >= 2 && dragRef.current?.kind === "pinch") {
      updatePinch();
      return;
    }
    const drag = dragRef.current;
    if (!drag) {
      if (hostRef.current) hostRef.current.style.cursor = sampler.active ? "crosshair" : cursorFor(screen);
      return;
    }
    const current = useStudio.getState().doc;
    if (!current) return;
    const active = viewRef.current;
    const vp = viewport();
    if (drag.kind === "pan") {
      fitted.current = null;
      setView(clampPan({ zoom: active.zoom, panX: drag.panX + screen.x - drag.sx, panY: drag.panY + screen.y - drag.sy }, current, vp, contentBounds(current, measure, pending.current)));
      return;
    }
    const docPoint = screenToDoc(screen, active, current, vp);
    if (drag.kind === "move") {
      const dx = docPoint.x - drag.startDoc.x;
      const dy = docPoint.y - drag.startDoc.y;
      if (!drag.moved && Math.hypot(dx, dy) * active.zoom < 8) return;
      cancelPress();
      ensureGesture(drag);
      let x = drag.origin.x + dx;
      let y = drag.origin.y + dy;
      if (event.shiftKey) {
        if (Math.abs(dx) > Math.abs(dy)) y = drag.origin.y;
        else x = drag.origin.x;
      }
      const layer = current.layers.find((item) => item.id === drag.id);
      if (!layer) return;
      const size = measure(layer);
      if (event.altKey) guidesRef.current = [];
      else {
        const others = current.layers
          .filter((item) => item.id !== layer.id && !item.hidden)
          .map((item) => {
            const box = measure(item);
            return { x: item.x, y: item.y, w: box.w, h: box.h };
          });
        const snapped = snapPosition(x, y, size, current, others, 6 / active.zoom);
        x = snapped.x;
        y = snapped.y;
        guidesRef.current = snapped.guides;
      }
      // As in Figma, the pointer decides: over the design the layer belongs to it, beside it it is loose.
      const loose = !isOverDesign(current, docPoint);
      patchLayer(drag.id, (item) => {
        item.x = x;
        item.y = y;
        if (loose) item.loose = true;
        else delete item.loose;
      }, false);
      if (layer.loose && !loose && drag.wasLoose) useStudio.getState().patchDoc((draft) => tuckBehind(draft, drag.id, measure), false);
      return;
    }
    if (drag.kind === "rotate") {
      ensureGesture(drag);
      const layer = current.layers.find((item) => item.id === drag.id);
      if (!layer) return;
      const angle = Math.atan2(docPoint.y - layer.y, docPoint.x - layer.x);
      let rotation = drag.startRot + (angle - drag.startAngle);
      if (!event.altKey) rotation = snapRotation(rotation);
      patchLayer(drag.id, (item) => {
        item.rotation = rotation;
      }, false);
      return;
    }
    if (drag.kind === "resize") {
      ensureGesture(drag);
      const layer = useStudio.getState().doc?.layers.find((item) => item.id === drag.id);
      if (!layer) return;
      applyResize(layer, drag, docPoint);
    }
  }

  function applyResize(layer: Layer, drag: Extract<Drag, { kind: "resize" }>, docPoint: Point) {
    const ratio = Math.hypot(docPoint.x - layer.x, docPoint.y - layer.y) / drag.startDist;
    if (layer.type === "text" && CORNERS.has(drag.handle)) {
      patchLayer(layer.id, (item) => {
        if (item.type === "text") item.size = Math.min(480, Math.max(8, drag.startSize * ratio));
      }, false);
      return;
    }
    if (layer.type === "text" && (drag.handle === "e" || drag.handle === "w")) {
      const local = toLocal(layer, docPoint);
      const maxWidth = Math.min(layer ? useStudio.getState().doc!.width * 1.4 : 800, Math.max(40, Math.abs(local.x) * 2 - layer.padX * 2));
      patchLayer(layer.id, (item) => {
        if (item.type !== "text") return;
        item.fixedWidth = true;
        item.maxWidth = maxWidth;
      }, false);
      return;
    }
    if (layer.type === "image" && CORNERS.has(drag.handle)) {
      patchLayer(layer.id, (item) => {
        if (item.type !== "image") return;
        const width = Math.max(16, drag.startSize * ratio);
        if (item.height) item.height *= width / item.width;
        item.width = width;
      }, false);
      return;
    }
    if (layer.type === "shape" && CORNERS.has(drag.handle)) {
      patchLayer(layer.id, (item) => {
        if (item.type !== "shape") return;
        item.width = Math.max(4, drag.startW * ratio);
        item.height = Math.max(4, drag.startH * ratio);
      }, false);
      return;
    }
    if (layer.type === "shape" && (drag.handle === "e" || drag.handle === "w")) {
      const local = toLocal(layer, docPoint);
      patchLayer(layer.id, (item) => {
        if (item.type === "shape") item.width = Math.max(4, Math.abs(local.x) * 2);
      }, false);
      return;
    }
    if (layer.type === "shape" && (drag.handle === "n" || drag.handle === "s")) {
      const local = toLocal(layer, docPoint);
      patchLayer(layer.id, (item) => {
        if (item.type === "shape") item.height = Math.max(2, Math.abs(local.y) * 2);
      }, false);
    }
  }

  function pointOf(event: { clientX: number; clientY: number }): Point | null {
    const current = useStudio.getState().doc;
    return current && screenToDoc(screenFromEvent(event), viewRef.current, current, viewport());
  }

  function onPointerUp(event: React.PointerEvent<HTMLCanvasElement>) {
    cancelPress();
    pointers.current.delete(event.pointerId);
    if (pointers.current.size >= 1) {
      if (pointers.current.size === 1) dragRef.current = null;
      return;
    }
    const drag = dragRef.current;
    guidesRef.current = [];
    dragRef.current = null;
    if (drag?.kind === "move" && !drag.moved && drag.drill) {
      const current = useStudio.getState().doc;
      const group = current?.layers.find((item) => item.id === drag.id);
      const childId = group?.type === "group" ? childAt(group, drag.startDoc) : null;
      useStudio.getState().select(childId ?? drag.id);
    } else if (drag?.kind === "move" && drag.moved && useStudio.getState().selectedId !== drag.id) {
      useStudio.getState().select(drag.id);
    }
    if (drag?.kind === "move" && drag.moved) {
      patchLayer(drag.id, (item) => {
        item.x = Math.round(item.x);
        item.y = Math.round(item.y);
      }, false);
      const dropped = useStudio.getState().doc?.layers.find((item) => item.id === drag.id);
      const at = pointOf(event);
      if (drag.wasLoose && dropped && !dropped.loose && at) {
        let placed = drag.id;
        useStudio.getState().patchDoc((draft) => {
          placed = placeInside(draft, drag.id, measure, { at, from: drag.origin });
        }, false);
        useStudio.getState().select(placed);
      }
    }
    if (drag && drag.kind !== "pan" && drag.kind !== "pinch" && drag.moved) useStudio.getState().endGesture();
    settleView();
  }

  function startPinch() {
    const points = [...pointers.current.values()];
    const first = points[0];
    const second = points[1];
    const current = useStudio.getState().doc;
    if (!first || !second || !current) return;
    const mid = { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 };
    const before = dragRef.current;
    // A second finger ends a move that was under way, or its undo step would stay open.
    if (before && "moved" in before && before.moved) useStudio.getState().endGesture();
    dragRef.current = {
      kind: "pinch",
      span: Math.max(1, Math.hypot(first.x - second.x, first.y - second.y)),
      zoom: viewRef.current.zoom,
      anchor: screenToDoc(mid, viewRef.current, current, viewport()),
    };
    fitted.current = null;
  }

  function showZoom() {
    if (zoomTimer.current) clearTimeout(zoomTimer.current);
    zoomTimer.current = setTimeout(() => setZoomShown(false), 1600);
    setZoomShown(true);
  }

  function updatePinch() {
    const drag = dragRef.current;
    const current = useStudio.getState().doc;
    if (!drag || drag.kind !== "pinch" || !current) return;
    const points = [...pointers.current.values()];
    const first = points[0];
    const second = points[1];
    if (!first || !second) return;
    const mid = { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 };
    showZoom();
    const zoom = clampZoom(drag.zoom * (Math.hypot(first.x - second.x, first.y - second.y) / drag.span));
    const vp = viewport();
    setView(
      clampPan(
        {
          zoom,
          panX: mid.x - vp.w / 2 + (current.width * zoom) / 2 - drag.anchor.x * zoom,
          panY: mid.y - vp.h / 2 + (current.height * zoom) / 2 - drag.anchor.y * zoom,
        },
        current,
        vp,
        contentBounds(current, measure, pending.current),
      ),
    );
  }

  function zoomBy(factor: number) {
    const current = useStudio.getState().doc;
    if (!current) return;
    fitted.current = null;
    setView(clampPan({ ...viewRef.current, zoom: clampZoom(viewRef.current.zoom * factor) }, current, viewport(), contentBounds(current, measure, pending.current)));
  }

  function fittedView(mode: "design" | "all", current: DesignDoc, vp: Viewport): View {
    if (mode === "all") return fitBounds(vp, current, contentBounds(current, measure, pending.current));
    return { zoom: fitZoom(vp, current), panX: 0, panY: 0 };
  }

  /** Once nothing is left beside the design it gets the whole stage back, but never in the middle of a drag. */
  function settleView() {
    const current = useStudio.getState().doc;
    if (!current || dragRef.current || pending.current || fitted.current !== "all" || looseLayers(current).length > 0) return;
    fitted.current = "design";
    setView(fittedView("design", current, viewport()));
  }

  /** The design; pressed again, everything beside it too. */
  function fit() {
    const current = useStudio.getState().doc;
    if (!current) return;
    fitted.current = fitted.current === "design" && looseLayers(current).length > 0 ? "all" : "design";
    setView(fittedView(fitted.current, current, viewport()));
  }

  function showPending(place: Bounds | null) {
    pending.current = place;
    const current = useStudio.getState().doc;
    if (!current || !place) return;
    fitted.current = "all";
    setView(fittedView("all", current, viewport()));
  }

  const selected = doc?.layers.find((layer) => layer.id === selectedId);
  const editingLayer = editing && selected?.type === "text" ? selected : null;

  return (
    <div
      ref={hostRef}
      className="relative min-h-0 min-w-0 flex-1 touch-none select-none bg-stage [-webkit-touch-callout:none]"
      onDragOver={(event) => {
        if ([...event.dataTransfer.items].some((item) => item.type.startsWith("image/"))) event.preventDefault();
      }}
      onDrop={(event) => {
        event.preventDefault();
        const file = [...event.dataTransfer.files].find((item) => item.type.startsWith("image/"));
        if (!file) return;
        void readImageFile(file)
          .then((src) => useStudio.getState().addImage(src))
          .catch(() => useStudio.getState().showToast("Couldn’t read that image."));
      }}
      onDoubleClick={(event) => {
        const current = useStudio.getState().doc;
        if (!current) return;
        const screen = screenFromEvent(event);
        const point = screenToDoc(screen, viewRef.current, current, viewport());
        const hit = hitTest(current, point);
        if (!hit) return fit();
        if (hit?.type === "group") {
          const childId = childAt(hit, point);
          if (childId) useStudio.getState().select(childId);
          return;
        }
        if (hit?.type === "text") {
          useStudio.getState().select(hit.id);
          useStudio.getState().startEditing();
        }
      }}
      onContextMenu={(event) => {
        event.preventDefault();
        // Touch long-press already opened the menu from our own timer.
        if (Date.now() - lastLongPress.current < 1200 || menu) return;
        const native = event.nativeEvent as PointerEvent;
        if (native.pointerType && native.pointerType !== "mouse") return;
        const current = useStudio.getState().doc;
        if (!current) return;
        const screen = screenFromEvent(event);
        const target = menuTarget(screenToDoc(screen, viewRef.current, current, viewport()));
        if (target) openMenu(target, screen);
      }}
    >
      <canvas
        ref={canvasRef}
        className="absolute inset-0 h-full w-full"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      />
      {editingLayer ? (
        <textarea
          ref={textRef}
          value={editingLayer.text}
          aria-label="Edit text"
          dir="auto"
          onChange={(event) => {
            const value = event.target.value;
            if (!typing.current) {
              useStudio.getState().beginGesture();
              typing.current = true;
            }
            patchLayer(editingLayer.id, (item) => {
              if (item.type === "text") item.text = value;
            }, false);
          }}
          onBlur={() => {
            if (typing.current) {
              typing.current = false;
              useStudio.getState().endGesture();
            }
            useStudio.getState().stopEditing();
          }}
          className="absolute z-10 resize-none overflow-hidden bg-transparent"
        />
      ) : null}
      {doc && !doc.layers.some((layer) => !layer.loose) ? (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="rounded-md bg-surface px-4 py-3 text-center shadow-ring">
            <p className="text-sm text-fg">Empty canvas</p>
            <p className="mt-1 text-xs text-muted">Add text, an image, a shape or a block.</p>
          </div>
        </div>
      ) : null}
      {doc ? <AiImageStage doc={doc} view={view} onPlace={showPending} /> : null}
      <LayersCorner />
      {menu ? (
        <LayerMenu
          layerId={menu.id}
          anchor={{ x: menu.x, y: menu.y }}
          bounds={viewport()}
          onClose={() => setMenu(null)}
        />
      ) : null}
      {/* Phones zoom with two fingers: the value shows while it changes, and a tap on it fits the design again. */}
      {zoomShown ? (
        <button
          type="button"
          aria-label="Fit canvas"
          onClick={() => {
            fit();
            setZoomShown(false);
          }}
          className="absolute left-1/2 top-3 z-20 flex h-9 -translate-x-1/2 items-center gap-1.5 rounded-full bg-bg/85 px-3 text-xs tabular-nums text-fg shadow-ring backdrop-blur-sm after:absolute after:-inset-1 lg:hidden"
        >
          {Math.round(view.zoom * 100)}%
          <Maximize className="size-3 text-muted" aria-hidden="true" />
        </button>
      ) : null}
      <div className="absolute bottom-3 left-1/2 z-20 hidden -translate-x-1/2 items-center gap-1 rounded-md bg-surface/95 px-1 shadow-ring backdrop-blur-sm lg:flex">
        <button type="button" aria-label="Zoom out" onClick={() => zoomBy(1 / 1.15)} className="flex size-10 items-center justify-center text-muted hover:text-fg">
          <Minus className="size-4" />
        </button>
        <span className="w-12 text-center text-xs tabular-nums text-fg">{Math.round(view.zoom * 100)}%</span>
        <button type="button" aria-label="Zoom in" onClick={() => zoomBy(1.15)} className="flex size-10 items-center justify-center text-muted hover:text-fg">
          <Plus className="size-4" />
        </button>
        <button type="button" aria-label="Fit canvas" onClick={fit} className="flex size-10 items-center justify-center text-muted hover:text-fg">
          <Maximize className="size-4" />
        </button>
      </div>
    </div>
  );
}
