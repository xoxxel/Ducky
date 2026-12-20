/**
 * Font registry. Every family declared here must have matching @font-face rules
 * in styles.css. Variable families expose a weight range (slider + presets);
 * static families expose only the weights that have a file.
 */
export type FontScript = "Latin" | "Persian";

export type FontFamily = {
  /** CSS family name; stored on text layers, so never rename an existing one. */
  name: string;
  /** Name shown in the picker. */
  label: string;
  script: FontScript;
  style: string;
  sample: string;
  /** Variable fonts: any weight in [min, max]. */
  range?: { min: number; max: number };
  /** Weights that can be chosen (the presets, for variable fonts). */
  weights: readonly number[];
  defaultWeight: number;
};

const STANDARD = [100, 200, 300, 400, 500, 600, 700, 800, 900, 950, 1000];

function variable<N extends string>(
  family: Omit<FontFamily, "weights" | "range" | "name"> & { name: N },
  min: number,
  max: number,
): FontFamily & { name: N } {
  return {
    ...family,
    range: { min, max },
    weights: STANDARD.filter((weight) => weight >= min && weight <= max),
  };
}

function fixed<N extends string>(family: Omit<FontFamily, "range" | "name"> & { name: N }): FontFamily & { name: N } {
  return family;
}

const FA_SAMPLE = "طراحی زیبا ۱۲۳";
const FA_DISPLAY = "طراحی زیبا";

export const FONT_FAMILIES = [
  variable({ name: "IRANSans", label: "IRANSans X", script: "Persian", style: "Sans", sample: FA_SAMPLE, defaultWeight: 400 }, 100, 1000),
  variable({ name: "Yekan Bakh", label: "Yekan Bakh", script: "Persian", style: "Sans", sample: FA_SAMPLE, defaultWeight: 400 }, 100, 950),
  variable({ name: "Lahzeh", label: "Lahzeh", script: "Persian", style: "Sans", sample: FA_SAMPLE, defaultWeight: 400 }, 100, 900),
  fixed({
    name: "Morabba",
    label: "Morabba",
    script: "Persian",
    style: "Display",
    sample: FA_DISPLAY,
    weights: [200, 300, 400, 500, 600, 700, 800, 900, 950],
    defaultWeight: 700,
  }),
  variable({ name: "Abar Low", label: "Abar Low", script: "Persian", style: "Display", sample: FA_DISPLAY, defaultWeight: 600 }, 400, 1000),
  variable({ name: "Abar Mid", label: "Abar Mid", script: "Persian", style: "Display", sample: FA_DISPLAY, defaultWeight: 600 }, 400, 1000),
  variable({ name: "Abar High", label: "Abar High", script: "Persian", style: "Display", sample: FA_DISPLAY, defaultWeight: 600 }, 400, 1000),
  variable({ name: "Mikhak", label: "Mikhak", script: "Persian", style: "Sans", sample: FA_SAMPLE, defaultWeight: 400 }, 100, 900),
  fixed({ name: "Tanha", label: "Tanha", script: "Persian", style: "Display", sample: FA_DISPLAY, weights: [400], defaultWeight: 400 }),
  fixed({ name: "Digi Hilan", label: "Digi Hilan", script: "Persian", style: "Display", sample: FA_DISPLAY, weights: [700], defaultWeight: 700 }),
  variable({ name: "Satoshi", label: "Satoshi", script: "Latin", style: "Sans", sample: "Design 123", defaultWeight: 400 }, 300, 900),
  fixed({ name: "Oddval", label: "Oddval", script: "Latin", style: "Display", sample: "Design 123", weights: [600], defaultWeight: 600 }),
];

export type FontName = (typeof FONT_FAMILIES)[number]["name"];

const WEIGHT_NAMES: Record<number, string> = {
  100: "Thin",
  200: "ExtraLight",
  300: "Light",
  400: "Regular",
  500: "Medium",
  600: "SemiBold",
  700: "Bold",
  800: "ExtraBold",
  900: "Black",
  950: "ExtraBlack",
  1000: "Heavy",
};

export function weightName(weight: number): string {
  return WEIGHT_NAMES[weight] ?? String(weight);
}

export function fontOptionFor(font: string): (typeof FONT_FAMILIES)[number] {
  return FONT_FAMILIES.find((option) => option.name === font) ?? FONT_FAMILIES[0];
}

/** Nearest weight the family can actually draw. */
export function clampWeight(font: string, weight: number): number {
  const option: FontFamily = fontOptionFor(font);
  if (option.range) return Math.min(option.range.max, Math.max(option.range.min, Math.round(weight)));
  return option.weights.reduce(
    (best, w) => (Math.abs(w - weight) < Math.abs(best - weight) ? w : best),
    option.defaultWeight,
  );
}

/** CSS font-family value with fallbacks; names are quoted because some contain spaces. */
export function fontStack(font: string): string {
  // IRANSans covers Persian glyphs while another family is still loading.
  return `"${fontOptionFor(font).name}", "IRANSans", sans-serif`;
}

/** Full CSS/canvas `font` shorthand. */
export function fontShorthand(font: string, weight: number, size: number): string {
  return `${weight} ${size}px ${fontStack(font)}`;
}

/* ---------- On-demand loading ----------
 * Font files are fetched only when a design (or the picker) uses them. The canvas
 * cannot wait for a font, so we request it, draw with the fallback, and redraw
 * when it arrives (listeners are notified). */

const requested = new Set<string>();
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

export function onFontLoaded(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function key(font: string, weight: number) {
  const option: FontFamily = fontOptionFor(font);
  // A variable font is one file, so one request covers every weight.
  return option.range ? option.name : `${option.name}:${weight}`;
}

/** Starts loading a face if needed (cheap to call on every draw). */
export function requestFont(font: string, weight: number): void {
  if (typeof document === "undefined" || !document.fonts) return;
  const id = key(font, weight);
  if (requested.has(id)) return;
  requested.add(id);
  void document.fonts
    .load(fontShorthand(font, weight, 32))
    .then(notify)
    .catch(() => {
      requested.delete(id);
    });
}

/** Resolves once every listed face is loaded (before exports and thumbnails). */
export async function loadFonts(faces: Iterable<{ font: string; weight: number }>): Promise<void> {
  if (typeof document === "undefined" || !document.fonts) return;
  const specs = new Set<string>();
  for (const { font, weight } of faces) {
    requested.add(key(font, weight));
    specs.add(fontShorthand(font, weight, 32));
  }
  await Promise.all([...specs].map((spec) => document.fonts.load(spec).catch(() => [])));
}
