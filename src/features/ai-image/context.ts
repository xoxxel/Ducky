/**
 * Reads what a picture has to match from a design: its use, its colors and the space left free by
 * the text. Pure: the caller measures layers, so this also runs without a browser.
 */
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

/** The whole canvas, its background, or the frame of one image layer. */
export type Target = { kind: "canvas" } | { kind: "background" } | { kind: "layer"; id: string };
export type BoxOf = (layer: Layer) => Size;

const WHOLE: Area = { x: 0, y: 0, w: 1, h: 1 };
const DECORATION = new Set(["Number", "Number shadow", "Pattern", "Logo", "Mark", "Next", "Like", "Save"]);

const everyLayer = (doc: DesignDoc): Layer[] =>
  doc.layers.flatMap((layer) => (layer.type === "group" ? [layer, ...layer.children] : [layer]));

export function imageLayer(doc: DesignDoc, id: string): ImageLayer | null {
  const layer = everyLayer(doc).find((item) => item.id === id);
  return layer?.type === "image" ? layer : null;
}

/** A picture that fills the canvas has text on top of it, unlike a picture in a frame. */
export function coversCanvas(doc: DesignDoc, layer: Layer, boxOf: BoxOf): boolean {
  if (layer.rotation !== 0 || !doc.layers.some((item) => item.id === layer.id)) return false;
  const { w, h } = boxOf(layer);
  const slack = Math.min(doc.width, doc.height) * 0.01;
  return (
    layer.x - w / 2 <= slack &&
    layer.y - h / 2 <= slack &&
    layer.x + w / 2 >= doc.width - slack &&
    layer.y + h / 2 >= doc.height - slack
  );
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

/** The most saturated color among those used at least twice (or among all, if none is). */
function accentOf(doc: DesignDoc, mainColor: string): string {
  const uses = new Map<string, number>();
  const count = (color: string | null | undefined) => {
    const hex = cleanHex(color);
    if (hex) uses.set(hex, (uses.get(hex) ?? 0) + 1);
  };
  for (const layer of everyLayer(doc)) {
    if (layer.hidden || DECORATION.has(layer.name)) continue;
    if (layer.type === "text") [layer.color, layer.bg, layer.marker?.color].forEach(count);
    else if (layer.type === "shape" || layer.type === "group") count(layer.fill);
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
  const taken = doc.layers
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
