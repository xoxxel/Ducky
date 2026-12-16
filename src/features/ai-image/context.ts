/**
 * Reads what a picture has to match from a design: its use, its colors and the space left free by
 * the text. Pure: the caller measures layers, so this also runs without a browser.
 */
import { coversCanvas, insideLayers, type BoxOf } from "../../studio/board.ts";
import type { DesignDoc, GroupLayer, ImageLayer, Layer, Size } from "../../studio/types.ts";

export const USES = ["reel", "cover", "content", "compare", "end", "generic"] as const;
export const TONES = ["color", "dark", "light"] as const;
export type Use = (typeof USES)[number];
export type Tone = (typeof TONES)[number];
/** Fractions of the picture. */
export type Area = { x: number; y: number; w: number; h: number };
export type PictureContext = {
  width: number;
  height: number;
  use: Use;
  tone: Tone;
  mainColor: string;
  accentColor: string;
  freeArea: Area;
};

/** What the picture is made for: the whole canvas, or the size of one image layer. */
export type Target = { kind: "canvas" } | { kind: "layer"; id: string };

/** What the panel lets people choose. "auto" follows the design; the "none" color has no background. */
export const SHAPES = { "4:5": 4 / 5, "1:1": 1, "9:16": 9 / 16, "16:9": 16 / 9 } as const;
export type Shape = "auto" | keyof typeof SHAPES;
export type Choices = { color: string; shape: Shape };
export const DEFAULT_CHOICES: Choices = { color: "auto", shape: "auto" };

const WHOLE: Area = { x: 0, y: 0, w: 1, h: 1 };
const DECORATION = new Set(["Number", "Number shadow", "Pattern", "Logo", "Mark", "Next", "Like", "Save"]);

const withChildren = (layers: Layer[]): Layer[] =>
  layers.flatMap((layer) => (layer.type === "group" ? [layer, ...layer.children] : [layer]));
const everyLayer = (doc: DesignDoc): Layer[] => withChildren(insideLayers(doc));

export function imageLayer(doc: DesignDoc, id: string): ImageLayer | null {
  const layer = withChildren(doc.layers).find((item) => item.id === id);
  return layer?.type === "image" ? layer : null;
}

export function purposeOf(doc: DesignDoc): Use {
  const names = new Set(everyLayer(doc).map((layer) => layer.name));
  if (doc.formatId === "ig-story") return "reel";
  if (names.has("Card 1")) return "compare";
  if (names.has("Button")) return "end";
  if (names.has("Number") || names.has("Content")) return "content";
  if (names.has("Pill")) return "cover";
  return "generic";
}

function rgb(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

/** Six-digit lowercase hex, or null for anything else (e.g. "none" or a half-typed color). */
function cleanHex(color: string | null | undefined): string | null {
  return color && /^#[\da-f]{6}$/i.test(color) ? color.toLowerCase() : null;
}

export function toneOf(hex: string): Tone {
  const [r, g, b] = rgb(hex);
  const light = (r * 299 + g * 587 + b * 114) / 1000;
  return light > 205 ? "light" : light < 62 ? "dark" : "color";
}

function strengthOf(hex: string): number {
  const channels = rgb(hex);
  const max = Math.max(...channels);
  return max === 0 ? 0 : (max - Math.min(...channels)) / max;
}

const paintsOf = (layer: Layer): (string | null | undefined)[] =>
  layer.type === "text" ? [layer.color, layer.bg, layer.marker?.color] : layer.type === "shape" || layer.type === "group" ? [layer.fill] : [];

/** The most saturated color among those used at least twice (or among all, if none is). */
function accentOf(doc: DesignDoc, mainColor: string): string {
  const uses = new Map<string, number>();
  const count = (color: string | null | undefined) => {
    const hex = cleanHex(color);
    if (hex) uses.set(hex, (uses.get(hex) ?? 0) + 1);
  };
  for (const layer of everyLayer(doc)) {
    if (layer.hidden || DECORATION.has(layer.name)) continue;
    paintsOf(layer).forEach(count);
  }
  const all = [...uses];
  const common = all.filter(([, times]) => times > 1);
  const best = (common.length ? common : all).sort(
    ([one, oneTimes], [two, twoTimes]) => strengthOf(two) - strengthOf(one) || twoTimes - oneTimes,
  )[0];
  return best?.[0] ?? (toneOf(mainColor) === "light" ? "#1c1b19" : "#ffffff");
}

const hasContent = (group: GroupLayer) => !!group.fill || group.children.some((child) => !child.hidden);

/** Text, buttons and cards. Pictures and full-width strips of color are part of the backdrop. */
function blocks(doc: DesignDoc, layer: Layer, size: Size): boolean {
  if (layer.hidden || DECORATION.has(layer.name) || layer.type === "image") return false;
  if (layer.type === "group") return hasContent(layer);
  return layer.type === "text" || size.w < doc.width;
}

/** The tallest horizontal band of the canvas with nothing to read in it. */
function freeBand(doc: DesignDoc, boxOf: BoxOf, use: Use): Area {
  const [from, to] = use === "reel" ? [0.15, 0.85] : [0, 0.9];
  const taken = insideLayers(doc)
    .flatMap((layer) => {
      const size = boxOf(layer);
      if (!blocks(doc, layer, size)) return [];
      const half = (Math.abs(size.w * Math.sin(layer.rotation)) + Math.abs(size.h * Math.cos(layer.rotation))) / 2;
      return [{ top: (layer.y - half) / doc.height, bottom: (layer.y + half) / doc.height }];
    })
    .sort((one, two) => one.top - two.top);

  let best = { y: from, h: 0 };
  let at: number = from;
  for (const { top, bottom } of [...taken, { top: to, bottom: to }]) {
    const end = Math.min(to, top);
    if (end - at > best.h) best = { y: at, h: end - at };
    at = Math.max(at, bottom);
  }
  const round = (value: number) => Math.round(value * 1000) / 1000;
  return { x: 0.04, y: round(best.y), w: 0.92, h: round(best.h) };
}

/** `photoColor` is the average color of the background photo, when there is one. */
export function describeDesign(doc: DesignDoc, boxOf: BoxOf, target: Target, photoColor?: string | null): PictureContext {
  const layer = target.kind === "layer" ? imageLayer(doc, target.id) : null;
  const size = layer ? boxOf(layer) : { w: doc.width, h: doc.height };
  const use = purposeOf(doc);
  const mainColor = (doc.background.image && cleanHex(photoColor)) || cleanHex(doc.background.color) || "#ffffff";
  return {
    width: Math.round(size.w),
    height: Math.round(size.h),
    use,
    tone: toneOf(mainColor),
    mainColor,
    accentColor: accentOf(doc, mainColor),
    freeArea: layer && !coversCanvas(doc, layer, boxOf) ? WHOLE : freeBand(doc, boxOf, use),
  };
}

/** The context after the choices made in the panel. */
export function applyChoices(context: PictureContext, doc: DesignDoc, { color, shape }: Choices): PictureContext {
  const next = { ...context };
  const chosen = cleanHex(color);
  if (chosen) {
    next.mainColor = chosen;
    next.tone = toneOf(chosen);
    if (next.accentColor === chosen) next.accentColor = next.tone === "light" ? "#1c1b19" : "#ffffff";
  }
  if (shape !== "auto") {
    const ratio = SHAPES[shape];
    const width = Math.round(Math.min(doc.width, doc.height * ratio));
    const height = Math.round(width / ratio);
    // Another shape can't lie behind the design's text, so nothing has to stay empty.
    if (Math.abs(width - context.width) > 2 || Math.abs(height - context.height) > 2) Object.assign(next, { width, height, freeArea: WHOLE });
  }
  if (color === "none") next.freeArea = WHOLE;
  return next;
}

/** The design's own colors, the most used first. */
export function colorsOf(doc: DesignDoc): string[] {
  const uses = new Map<string, number>();
  for (const color of [doc.background.color, ...everyLayer(doc).filter((layer) => !layer.hidden).flatMap(paintsOf)]) {
    const hex = cleanHex(color);
    if (hex) uses.set(hex, (uses.get(hex) ?? 0) + 1);
  }
  return [...uses].sort(([, one], [, two]) => two - one).map(([hex]) => hex);
}
