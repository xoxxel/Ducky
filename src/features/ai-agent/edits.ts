/**
 * What the assistant sees of a design, and the small style changes it may make. Pure, so it runs
 * in Node too: the browser checks and applies, the tests run the same code.
 */
import type { Background, DesignDoc, Layer } from "../../studio/types.ts";

export const HEX = /^#[0-9a-f]{6}$/i;

/** Longest text of one layer sent to the model; hidden prompts can be long. */
const MAX_TEXT = 1200;

const round = (value: number, places = 2) => Math.round(value * 10 ** places) / 10 ** places;

/** Every layer, with the items inside blocks right after their block. */
export function allLayers(layers: Layer[]): Layer[] {
  return layers.flatMap((layer) => (layer.type === "group" ? [layer, ...(layer.children as Layer[])] : [layer]));
}

export function findLayer(doc: DesignDoc, id: string): Layer | null {
  return allLayers(doc.layers).find((layer) => layer.id === id) ?? null;
}

/** One layer as the model reads it: only what it can act on or needs to understand the design. */
function describeLayer(layer: Layer, inside?: string): Record<string, unknown> {
  const out: Record<string, unknown> = { id: layer.id, type: layer.type === "group" ? "block" : layer.type, name: layer.name };
  if (inside) out.in_block = inside;
  if (layer.hidden) out.hidden = true;
  if (layer.opacity !== 1) out.opacity = round(layer.opacity);
  switch (layer.type) {
    case "text":
      out.text = layer.text.length > MAX_TEXT ? `${layer.text.slice(0, MAX_TEXT)}…` : layer.text;
      out.color = layer.color;
      if (layer.bg) out.bg = layer.bg;
      if (layer.strokeWidth > 0) Object.assign(out, { stroke: layer.stroke, stroke_width: layer.strokeWidth });
      break;
    case "shape":
      Object.assign(out, { shape: layer.shape, fill: layer.fill });
      if (layer.strokeWidth > 0) Object.assign(out, { stroke: layer.stroke, stroke_width: layer.strokeWidth });
      break;
    case "image":
      if (layer.ai?.subject) out.picture_of = String(layer.ai.subject).slice(0, 300);
      if (layer.svgColors === "single" && layer.tint) out.tint = layer.tint;
      break;
    case "group":
      if (layer.fill) out.fill = layer.fill;
      break;
  }
  return out;
}

function describeBackground(background: Background): Record<string, unknown> {
  return {
    kind: background.kind === "blend" ? "gradient" : "solid",
    color: background.color,
    ...(background.kind === "blend" && { color2: background.color2, angle: background.angle }),
    ...(background.image && { picture: true, dim: round(background.dim) }),
  };
}

/** The designs as the model reads them. */
export function describeDesigns(designs: DesignDoc[]): Record<string, unknown>[] {
  return designs.map((design) => ({
    id: design.id,
    title: design.title,
    size: `${design.width}x${design.height}`,
    background: describeBackground(design.background),
    layers: design.layers.flatMap((layer) =>
      layer.type === "group" ? [describeLayer(layer), ...layer.children.map((child) => describeLayer(child, layer.id))] : [describeLayer(layer)],
    ),
  }));
}

/* ---------- style changes ---------- */

export type StyleArgs = {
  color?: string;
  fill?: string | null;
  bg?: string | null;
  opacity?: number;
  hidden?: boolean;
  stroke?: string;
  stroke_width?: number;
};

export type BackgroundArgs = { kind?: "solid" | "gradient"; color?: string; color2?: string; angle?: number; dim?: number; remove_picture?: boolean };

const lower = (hex: string) => hex.toLowerCase();

/** Which of the asked changes this kind of layer can take; the rest are reported, not applied. */
export function styleProblems(layer: Layer, args: StyleArgs): string[] {
  const allowed: Record<Layer["type"], (keyof StyleArgs)[]> = {
    text: ["color", "bg", "opacity", "hidden", "stroke", "stroke_width"],
    shape: ["fill", "opacity", "hidden", "stroke", "stroke_width"],
    image: ["opacity", "hidden"],
    group: ["fill", "opacity", "hidden"],
  };
  return (Object.keys(args) as (keyof StyleArgs)[])
    .filter((key) => args[key] !== undefined && !allowed[layer.type].includes(key))
    .map((key) => `${key} doesn't apply to a ${layer.type === "group" ? "block" : layer.type} layer`);
}

/** Applies a style change to the layer in place. Returns what changed, in words. */
export function applyStyle(layer: Layer, args: StyleArgs): string[] {
  const changed: string[] = [];
  const set = <K extends string>(key: K, before: unknown, after: unknown, write: () => void) => {
    if (after === undefined || before === after) return;
    write();
    changed.push(key);
  };
  set("opacity", layer.opacity, args.opacity, () => (layer.opacity = args.opacity!));
  set("hidden", layer.hidden, args.hidden, () => (layer.hidden = args.hidden!));
  if (layer.type === "text") {
    set("color", layer.color, args.color && lower(args.color), () => (layer.color = lower(args.color!)));
    set("bg", layer.bg, args.bg === undefined ? undefined : args.bg && lower(args.bg), () => (layer.bg = args.bg ? lower(args.bg) : null));
  }
  if (layer.type === "shape" || layer.type === "group") {
    set("fill", layer.fill, args.fill === undefined ? undefined : args.fill && lower(args.fill), () => (layer.fill = args.fill ? lower(args.fill) : null));
  }
  if (layer.type === "text" || layer.type === "shape") {
    set("stroke", layer.stroke, args.stroke && lower(args.stroke), () => (layer.stroke = lower(args.stroke!)));
    set("stroke_width", layer.strokeWidth, args.stroke_width, () => (layer.strokeWidth = args.stroke_width!));
  }
  return changed;
}

/** Applies a background change to the design in place. Returns what changed, in words. */
export function applyBackground(doc: DesignDoc, args: BackgroundArgs): string[] {
  const before = JSON.stringify(doc.background);
  const background = { ...doc.background };
  if (args.kind) background.kind = args.kind === "gradient" ? "blend" : "solid";
  if (args.color) background.color = lower(args.color);
  if (args.color2) background.color2 = lower(args.color2);
  if (args.angle !== undefined) background.angle = ((Math.round(args.angle) % 360) + 360) % 360;
  if (args.dim !== undefined) background.dim = args.dim;
  if (args.remove_picture) background.image = null;
  doc.background = background;
  if (JSON.stringify(background) === before) return [];
  return (Object.keys(args) as (keyof BackgroundArgs)[]).filter((key) => args[key] !== undefined);
}

/** Light or dark, for choosing a picture style that suits the design. */
export function toneOfColor(hex: string): "light" | "dark" | "color" {
  const value = Number.parseInt(hex.slice(1), 16);
  const [r, g, b] = [(value >> 16) & 255, (value >> 8) & 255, value & 255];
  const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  const spread = (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
  if (spread > 0.35 && luminance > 0.2 && luminance < 0.85) return "color";
  return luminance < 0.45 ? "dark" : "light";
}
