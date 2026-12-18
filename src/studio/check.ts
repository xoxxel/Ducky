/**
 * Checks a design that came from outside the app (a file, a backup, or an AI model) before it
 * is stored. Small mistakes are repaired and listed in `problems`; a design that can't be
 * drawn at all is refused (`doc: null`).
 *
 * Relative `.ts` imports let `node --test` load this file without a bundler.
 */
import { FONT_FAMILIES } from "./fonts.ts";
import { uid } from "./palette.ts";
import type { DesignDoc, Layer } from "@/studio/types";

type Raw = Record<string, unknown>;

export const MIN_SIDE = 16;
export const MAX_SIDE = 8192;
/** Far outside any design, but still safe to calculate with. */
const FAR = 100_000;

const isObject = (value: unknown): value is Raw => !!value && typeof value === "object" && !Array.isArray(value);
const isSide = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= MIN_SIDE && value <= MAX_SIDE;
const isPicture = (value: unknown): value is string => typeof value === "string" && /^data:image\//i.test(value);

export function checkDesign(raw: unknown): { doc: DesignDoc | null; problems: string[] } {
  const problems: string[] = [];
  const refuse = (reason: string) => ({ doc: null, problems: [reason] });

  if (!isObject(raw)) return refuse("The design is not an object.");
  if (typeof raw.version === "number" && raw.version > 1) return refuse("The design was made with a newer version of Ducky.");
  if (!isSide(raw.width) || !isSide(raw.height)) return refuse(`Width and height must be between ${MIN_SIDE} and ${MAX_SIDE}.`);
  if (!Array.isArray(raw.layers)) return refuse("The design has no list of layers.");
  const { width, height } = raw as { width: number; height: number };
  const unit = Math.min(width, height);

  /* Each reader returns a usable value. A missing field silently gets its default; a wrong one is reported. */
  const num = (from: Raw, key: string, fallback: number, min: number, max: number, where: string): number => {
    const value = from[key];
    if (value === undefined) return fallback;
    if (typeof value !== "number" || !Number.isFinite(value)) {
      problems.push(`${where}: "${key}" is not a number.`);
      return fallback;
    }
    if (value < min || value > max) problems.push(`${where}: "${key}" is out of range.`);
    return Math.min(max, Math.max(min, value));
  };
  const pick = <T extends string>(from: Raw, key: string, options: readonly T[], where: string): T => {
    const value = from[key];
    if (options.includes(value as T)) return value as T;
    if (value !== undefined) problems.push(`${where}: "${key}" can't be "${String(value)}".`);
    return options[0]!;
  };
  const str = (from: Raw, key: string, fallback: string, where: string): string => {
    const value = from[key];
    if (typeof value === "string") return value;
    if (value !== undefined) problems.push(`${where}: "${key}" is not text.`);
    return fallback;
  };
  /** A color that may also be "none" (null). */
  const paint = (from: Raw, key: string, fallback: string | null, where: string): string | null =>
    from[key] === null ? null : from[key] === undefined ? fallback : str(from, key, fallback ?? "#202124", where);

  const ids = new Set<string>();
  const layer = (value: unknown, where: string, inBlock: boolean): Layer | null => {
    if (!isObject(value)) {
      problems.push(`${where}: not a layer.`);
      return null;
    }
    const type = value.type;
    if (type !== "text" && type !== "shape" && type !== "image" && type !== "group") {
      problems.push(`${where}: unknown layer type "${String(type)}".`);
      return null;
    }
    if (type === "group" && inBlock) {
      problems.push(`${where}: a block can't contain another block.`);
      return null;
    }
    if (type === "image" && !isPicture(value.src)) {
      problems.push(`${where}: the picture couldn’t be read.`);
      return null;
    }
    let id = typeof value.id === "string" && value.id ? value.id : uid();
    if (ids.has(id)) id = uid();
    ids.add(id);
    const base = {
      ...value,
      id,
      name: str(value, "name", "Layer", where),
      x: num(value, "x", inBlock ? 0 : width / 2, -FAR, FAR, where),
      y: num(value, "y", inBlock ? 0 : height / 2, -FAR, FAR, where),
      rotation: num(value, "rotation", 0, -FAR, FAR, where),
      opacity: num(value, "opacity", 1, 0, 1, where),
      locked: value.locked === true,
      hidden: value.hidden === true,
      shadow: value.shadow === true,
      loose: (value.loose === true && !inBlock) || undefined,
    };
    const size = (key: string, fallback: number, min = 0) => num(value, key, fallback, min, FAR, where);

    if (type === "text") {
      return {
        ...base,
        type,
        text: str(value, "text", "", where),
        font: pick(value, "font", FONT_FAMILIES.map((family) => family.name), where),
        weight: num(value, "weight", 400, 1, 1000, where),
        size: size("size", Math.round(unit * 0.05), 1),
        lineHeight: num(value, "lineHeight", 1.2, 0.1, 10, where),
        letterSpacing: num(value, "letterSpacing", 0, -1000, 1000, where),
        align: pick(value, "align", ["center", "left", "right"], where),
        color: str(value, "color", "#202124", where),
        bg: paint(value, "bg", null, where),
        padX: size("padX", 0),
        padY: size("padY", 0),
        radius: size("radius", 0),
        strokeWidth: size("strokeWidth", 0),
        stroke: str(value, "stroke", "#111111", where),
        fixedWidth: value.fixedWidth === true,
        maxWidth: size("maxWidth", Math.round(width * 0.78), 1),
        dir: value.dir === "rtl" || value.dir === "ltr" ? value.dir : undefined,
        shiftY: value.shiftY === undefined ? undefined : num(value, "shiftY", 0, -1, 1, where),
        marker:
          isObject(value.marker) && typeof value.marker.text === "string" && typeof value.marker.color === "string"
            ? { text: value.marker.text, color: value.marker.color }
            : undefined,
      };
    }
    if (type === "shape") {
      return {
        ...base,
        type,
        shape: pick(value, "shape", ["rect", "ellipse", "line"], where),
        width: size("width", unit * 0.3, 1),
        height: size("height", unit * 0.3, 1),
        radius: size("radius", 0),
        fill: paint(value, "fill", "#202124", where),
        strokeWidth: size("strokeWidth", 0),
        stroke: str(value, "stroke", "#111111", where),
      };
    }
    if (type === "image") {
      return { ...base, type, src: value.src as string, width: size("width", unit * 0.5, 1), height: value.height === undefined ? undefined : size("height", unit * 0.5, 1), radius: size("radius", 0) };
    }
    if (value.children !== undefined && !Array.isArray(value.children)) problems.push(`${where}: "children" is not a list.`);
    const children = Array.isArray(value.children) ? value.children : [];
    return {
      ...base,
      type,
      direction: pick(value, "direction", ["column", "row"], where),
      align: pick(value, "align", ["center", "start", "end"], where),
      gap: size("gap", 0),
      padding: size("padding", 0),
      fill: paint(value, "fill", null, where),
      radius: size("radius", 0),
      children: children
        .map((child, index) => layer(child, `${where}, item ${index + 1}`, true))
        .filter((child): child is Exclude<Layer, { type: "group" }> => !!child && child.type !== "group"),
    };
  };

  const layers = raw.layers
    .map((value, index) => layer(value, `Layer ${index + 1}`, false))
    .filter((value): value is Layer => !!value);

  const bg = isObject(raw.background) ? raw.background : {};
  if (bg.image && !isPicture(bg.image)) problems.push("Background: the picture couldn’t be read.");
  const now = Date.now();
  const doc: DesignDoc = {
    ...raw,
    version: 1,
    // Files written by hand or by an AI model may leave the id out.
    id: typeof raw.id === "string" && raw.id ? raw.id : uid(),
    title: str(raw, "title", "Untitled", "Design"),
    width,
    height,
    formatId: str(raw, "formatId", "custom", "Design"),
    background: {
      kind: pick(bg, "kind", ["solid", "blend"], "Background"),
      color: str(bg, "color", "#141518", "Background"),
      color2: str(bg, "color2", "#0c0d10", "Background"),
      angle: num(bg, "angle", 180, -FAR, FAR, "Background"),
      image: isPicture(bg.image) ? bg.image : null,
      dim: num(bg, "dim", 0.35, 0, 1, "Background"),
    },
    layers,
    folderId: typeof raw.folderId === "string" ? raw.folderId : null,
    createdAt: num(raw, "createdAt", now, 0, Number.MAX_SAFE_INTEGER, "Design"),
    updatedAt: num(raw, "updatedAt", now, 0, Number.MAX_SAFE_INTEGER, "Design"),
  };
  return { doc, problems };
}
