/**
 * Kardano's post templates. Each slide has a space for text and a space for the picture: text is
 * laid out first and made smaller if needed, then the photo is placed below it.
 * Runs in a browser, because text can only be measured with the real fonts loaded.
 */
import { fontShorthand } from "@/studio/fonts";
import { formatById } from "@/studio/formats";
import { LOCKUP, lockupUrl, markUrl, ORANGE, svgUrl } from "@/studio/kardano/brand";
import { placePhoto, type Box, type Photo } from "@/studio/kardano/place";
import { uid } from "@/studio/palette";
import { measure } from "@/studio/render";
import type { Align, ChildLayer, DesignDoc, GroupAlign, GroupLayer, ImageLayer, Layer, ShapeLayer, TextLayer } from "@/studio/types";

export type Theme = "orange" | "dark" | "light";
export type Side = { title: string; points: string[]; mark?: "check" | "cross"; image?: Photo };
export type Slide = {
  template: "reel" | "cover" | "content" | "compare" | "end";
  theme?: Theme;
  title: string;
  /** Under the title; in a pill on covers. */
  subtitle?: string;
  /** Large number behind the title, e.g. "03". */
  number?: string;
  /** A paragraph. */
  body?: string;
  /** Small title above the points. */
  heading?: string;
  points?: string[];
  /** Numbers the points instead of bullets. */
  ordered?: boolean;
  /** Bold closing line. */
  conclusion?: string;
  /** The extra section with a colored line beside it. */
  note?: { label?: string; text: string };
  /** compare: the first side is on the right. */
  sides?: [Side, Side];
  cta?: string;
  image?: Photo;
};

type Colors = { base: string; ink: string; soft: string; panel: string; pill: string; onPill: string; accent: string; ghost: number; echo?: number };
export const THEMES: Record<Theme, Colors> = {
  orange: { base: "#ee5a08", ink: "#ffffff", soft: "#ffffff", panel: "#d94c00", pill: "#ffffff", onPill: "#d94c00", accent: "#ffffff", ghost: 0.13 },
  dark: { base: "#101114", ink: "#ffffff", soft: "#c9cbd1", panel: "#1d1f24", pill: "#ffffff", onPill: "#17181b", accent: ORANGE, ghost: 0.13 },
  light: { base: "#ffffff", ink: "#26282c", soft: "#4d5056", panel: "#f3f3f4", pill: ORANGE, onPill: "#ffffff", accent: ORANGE, ghost: 0.07, echo: 0.03 },
};
export const DEFAULT_THEME: Record<Slide["template"], Theme> = { reel: "orange", cover: "orange", content: "dark", compare: "light", end: "orange" };

const W = 1080;
const EDGE = 64;
const INNER = W - EDGE * 2;
/** Space between the text and the picture. */
const GAP = 44;

const base = (name: string) => ({ id: uid(), name, x: 0, y: 0, rotation: 0, opacity: 1, locked: false, hidden: false, shadow: false });

function text(name: string, value: string, patch: Partial<TextLayer> & Pick<TextLayer, "size" | "color">): TextLayer {
  return {
    ...base(name),
    type: "text",
    text: value.trim(),
    font: "IRANSans",
    weight: 500,
    lineHeight: 1.6,
    letterSpacing: 0,
    align: "right",
    bg: null,
    padX: 0,
    padY: 0,
    radius: 0,
    strokeWidth: 0,
    stroke: "#111111",
    fixedWidth: true,
    maxWidth: INNER,
    dir: "rtl",
    ...patch,
  };
}

function picture(name: string, src: string, box: Box, patch: Partial<ImageLayer> = {}): ImageLayer {
  return { ...base(name), type: "image", src, x: box.x + box.w / 2, y: box.y + box.h / 2, width: box.w, radius: 0, svgColors: "original", ...patch };
}

function box(name: string, area: Box, fill: string, radius = 0): ShapeLayer {
  return {
    ...base(name),
    type: "shape",
    shape: "rect",
    x: area.x + area.w / 2,
    y: area.y + area.h / 2,
    width: area.w,
    height: area.h,
    radius,
    fill,
    strokeWidth: 0,
    stroke: "#111111",
  };
}

function stack(name: string, children: ChildLayer[], gap: number, align: GroupAlign, patch: Partial<GroupLayer> = {}): GroupLayer {
  return { ...base(name), type: "group", direction: "column", align, gap, padding: 0, fill: null, radius: 0, children, ...patch };
}

/** Puts a layer with its top at `y`, against the right margin or in the middle; returns its bottom. */
function drop(layer: Layer, y: number, align: Align, right = W - EDGE): number {
  const size = measure(layer);
  layer.x = align === "center" ? W / 2 : right - size.w / 2;
  layer.y = y + size.h / 2;
  return y + size.h;
}

/** A headline on one line if it fits at 72% of its size or more, otherwise wrapped. */
function headline(value: string, size: number, color: string, align: Align, maxWidth = INNER): TextLayer {
  const layer = text("Title", value, { font: "Morabba", weight: 800, size, color, align, maxWidth, lineHeight: 1.3 });
  const natural = measure({ ...layer, fixedWidth: false }).w;
  if (natural > maxWidth) {
    const ratio = maxWidth / natural;
    layer.size = Math.floor(size * (ratio >= 0.72 ? ratio * 0.99 : 0.82));
  }
  return layer;
}

function fade(name: string, area: Box, color: string, towards: "up" | "down", strength = 1): ImageLayer {
  // Eased stops: a plain two-stop fade leaves a visible band.
  const stops = [1, 0.86, 0.62, 0.34, 0.12, 0]
    .map((alpha, index) => `<stop offset="${index / 5}" stop-color="${color}" stop-opacity="${(alpha * strength).toFixed(3)}"/>`)
    .join("");
  const [from, to] = towards === "down" ? [0, 1] : [1, 0];
  const w = Math.round(area.w);
  const h = Math.max(8, Math.round(area.h));
  const inner = `<defs><linearGradient id="f" x1="0" x2="0" y1="${from}" y2="${to}">${stops}</linearGradient></defs><rect width="${w}" height="${h}" fill="url(#f)"/>`;
  return picture(name, svgUrl(w, h, inner), { x: area.x, y: area.y, w, h });
}

function chevron(circle: string, arrow: string, towards: "left" | "right"): string {
  const path = towards === "right" ? "M25 19l11 11-11 11" : "M35 19L24 30l11 11";
  return svgUrl(60, 60, `<circle cx="30" cy="30" r="30" fill="${circle}"/><path d="${path}" stroke="${arrow}" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>`);
}

function verdict(kind: "check" | "cross", color: string, sign: string): string {
  const path = kind === "check" ? "M18 31l8.5 8.5L42 22" : "M21 21l18 18M39 21L21 39";
  return svgUrl(60, 60, `<circle cx="30" cy="30" r="30" fill="${color}"/><path d="${path}" stroke="${sign}" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>`);
}

/** Logo and the "next" arrow along the bottom. Instagram adds the carousel dots itself. */
function footer(slide: Slide, colors: Colors, height: number): Layer[] {
  const line = height - 64;
  const logoHeight = 34;
  const logoWidth = (LOCKUP.w / LOCKUP.h) * logoHeight;
  const layers: Layer[] = [
    picture("Logo", lockupUrl(), { x: EDGE, y: line - logoHeight / 2, w: logoWidth, h: logoHeight }, { svgColors: "single", tint: colors.ink }),
  ];
  if (slide.template === "end") {
    const icon = (name: string, path: string, x: number) =>
      picture(name, svgUrl(48, 48, `<g transform="scale(2)" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${path}</g>`), { x, y: line - 24, w: 48, h: 48 }, { svgColors: "single", tint: colors.ink });
    layers.push(
      icon("Like", '<path d="M12 20.5s-8.5-4.9-8.5-11A4.7 4.7 0 0 1 12 6.8a4.7 4.7 0 0 1 8.5 2.7c0 6.1-8.5 11-8.5 11z"/>', W - EDGE - 124),
      icon("Save", '<path d="M6 3.5h12v17l-6-4-6 4z"/>', W - EDGE - 48),
    );
  } else {
    layers.push(picture("Next", chevron(colors.ink, colors.ink === "#ffffff" ? (slide.theme === "dark" ? "#17181b" : "#e85600") : "#ffffff", "right"), { x: W - EDGE - 58, y: line - 29, w: 58, h: 58 }));
  }
  return layers;
}

const PLACEHOLDER = "Picture";

/** Shows where the picture goes while a template has none. */
function emptyZone(zone: Box, ink: string): ImageLayer {
  const w = Math.round(zone.w);
  const h = Math.round(zone.h);
  const inner =
    `<rect x="2" y="2" width="${w - 4}" height="${h - 4}" rx="20" fill="${ink}" fill-opacity="0.08" stroke="${ink}" stroke-opacity="0.45" stroke-width="3" stroke-dasharray="16 12"/>` +
    `<g transform="translate(${w / 2 - 48} ${h / 2 - 48}) scale(4)" stroke="${ink}" stroke-opacity="0.7" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/></g>`;
  return picture(PLACEHOLDER, svgUrl(w, h, inner), zone);
}

type Scene = { layers: Layer[]; background: string; subject: Box | null };

/** The photo, blended into a plain background wherever it doesn't reach. */
function scene(slide: Slide, colors: Colors, zone: Box, height: number): Scene {
  const photo = slide.image;
  if (!photo) return { layers: [], background: colors.base, subject: null };
  const placed = placePhoto(photo, zone, { w: W, h: height });
  const { y, h } = placed.photo;
  const layers: Layer[] = [picture(PLACEHOLDER, photo.src, placed.photo, { svgColors: undefined })];
  if (photo.plain) return { layers, background: photo.top, subject: placed.subject };
  if (y > 0) {
    const reach = Math.min(260, Math.max(130, placed.subject.y - y));
    layers.push(fade("Blend top", { x: 0, y: y - 2, w: W, h: reach }, photo.top, "down"));
  }
  if (y + h < height) {
    layers.push(box("Floor", { x: 0, y: y + h - 1, w: W, h: height - y - h + 1 }, photo.bottom));
    const reach = Math.min(200, Math.max(60, y + h - placed.subject.y - placed.subject.h));
    layers.push(fade("Blend bottom", { x: 0, y: y + h - reach, w: W, h: reach }, photo.bottom, "up"));
  }
  if (slide.theme === "dark") layers.push(fade("Footer shade", { x: 0, y: height - 260, w: W, h: 260 }, "#08090a", "up", 0.85));
  if (slide.theme === "light") layers.push(fade("Footer shade", { x: 0, y: height - 170, w: W, h: 170 }, "#ffffff", "up", 0.9));
  return { layers, background: photo.top, subject: placed.subject };
}

/** `zone` is where the slide's picture goes, the full width of the canvas; none on a comparison. */
export type Built = { doc: DesignDoc; problems: string[]; zone?: Box };
type Laid = { layers: Layer[]; bottom: number };

/** Without a picture, text is larger and sits lower, so the slide doesn't look half empty. */
function settle(laid: Laid, limit: number): Laid {
  const shift = Math.min(150, Math.max(0, (limit - laid.bottom) * 0.35));
  for (const layer of laid.layers) layer.y += shift;
  return { ...laid, bottom: laid.bottom + shift };
}

/** Lays text out at full size, then smaller and smaller until it ends above `limit`. */
function fitText(lay: (scale: number) => Laid, limit: number, problems: string[], { smallest = 0.72, largest = 1 } = {}): Laid {
  let laid = lay(largest);
  for (let scale = largest - 0.04; laid.bottom > limit && scale > smallest - 0.01; scale -= 0.04) laid = lay(scale);
  if (laid.bottom > limit) problems.push(`Text is ${Math.round(laid.bottom - limit)}px too tall for its space. Shorten it or split the slide.`);
  return laid;
}

/** Where the glyphs of a one-line text are drawn, measured from its left end and its middle line. */
function inkOf(layer: TextLayer, value: string): { left: number; right: number; bottom: number } {
  const ctx = document.createElement("canvas").getContext("2d")!;
  ctx.font = fontShorthand(layer.font, layer.weight, layer.size);
  ctx.textBaseline = "middle";
  const ink = ctx.measureText(value);
  return { left: -ink.actualBoundingBoxLeft, right: ink.actualBoundingBoxRight, bottom: ink.actualBoundingBoxDescent };
}

const NUMBER = { size: 480, weight: 900, bottom: 347, hidden: 0.36 };

/**
 * The heavy number in the top left corner. A third of its first digit and a little of its top are
 * outside the slide. On white a fainter copy sits behind it, up and to the left.
 */
function ghostNumber(raw: string, colors: Colors): TextLayer[] {
  const value = raw.trim().padStart(2, /[\u06F0-\u06F9]/.test(raw) ? "\u06F0" : "0");
  const layer = text("Number", value, { font: "Satoshi", weight: NUMBER.weight, size: NUMBER.size, color: colors.echo ? "#000000" : colors.ink, lineHeight: 1, align: "left", fixedWidth: false, dir: "ltr", letterSpacing: -NUMBER.size * 0.02 });
  const first = inkOf(layer, value.charAt(0));
  // A "1" is narrow: cut as much as other digits, it would no longer read as one.
  const hidden = /^[1\u06F1]/.test(value) ? NUMBER.hidden / 3 : NUMBER.hidden;
  const start = -(first.right - first.left) * hidden - first.left;
  const number = { ...layer, x: start + measure(layer).w / 2, y: NUMBER.bottom - first.bottom, opacity: colors.ghost };
  if (!colors.echo) return [number];
  return [{ ...number, id: uid(), name: "Number shadow", x: number.x - 35, y: number.y - 28, opacity: colors.echo }, number];
}

function contentText(slide: Slide, colors: Colors, top: number): (scale: number) => Laid {
  return (scale) => {
    const px = (value: number) => Math.round(value * scale);
    const layers: Layer[] = [];
    const head: ChildLayer[] = [headline(slide.title, px(88), colors.ink, "right")];
    if (slide.subtitle) head.push(text("Subtitle", slide.subtitle, { size: px(41), color: colors.soft }));
    const header = stack("Header", head, px(10), "end");
    layers.push(header);
    let y = drop(header, top, "right");

    const main: ChildLayer[] = [];
    if (slide.body) main.push(text("Body", slide.body, { size: px(40), color: colors.ink, lineHeight: 1.7 }));
    if (slide.heading) main.push(text("Heading", slide.heading, { font: "Morabba", weight: 700, size: px(55), color: colors.ink, lineHeight: 1.4 }));
    slide.points?.forEach((point, index) => {
      const marker = { text: slide.ordered ? (index + 1).toLocaleString("fa-IR") : "•", color: colors.accent };
      main.push(text(`Point ${index + 1}`, point, { size: px(41), color: colors.ink, lineHeight: 1.5, marker }));
    });
    if (main.length) {
      const group = stack("Content", main, px(12), "end");
      layers.push(group);
      y = drop(group, y + px(38), "right");
    }
    if (slide.conclusion) {
      const line = text("Conclusion", slide.conclusion, { size: px(42), weight: 800, color: colors.ink });
      layers.push(line);
      y = drop(line, y + px(26), "right");
    }

    if (slide.note) {
      const inset = 34;
      const maxWidth = INNER - inset;
      const lines: ChildLayer[] = [];
      if (slide.note.label) lines.push(text("Note label", slide.note.label, { font: "Morabba", weight: 700, size: px(40), color: colors.accent, lineHeight: 1.35, maxWidth }));
      lines.push(text("Note", slide.note.text, { size: px(36), color: colors.soft, maxWidth }));
      const group = stack("Note", lines, px(4), "end");
      const start = y + px(40);
      y = drop(group, start, "right", W - EDGE - inset);
      layers.push(group, box("Note line", { x: W - EDGE - 7, y: start + 4, w: 7, h: y - start - 8 }, colors.accent, 4));
    }
    return { layers, bottom: y };
  };
}

function coverText(slide: Slide, colors: Colors, top: number): (scale: number) => Laid {
  return (scale) => {
    const px = (value: number) => Math.round(value * scale);
    const title = headline(slide.title, px(112), colors.ink, "center");
    const layers: Layer[] = [title];
    let y = drop(title, top, "center");
    if (slide.subtitle) {
      const size = px(46);
      const pill = text("Pill", slide.subtitle, { size, color: colors.onPill, bg: colors.pill, align: "center", fixedWidth: false, lineHeight: 1.4, padX: px(54), padY: px(22), radius: 200, weight: 600, shiftY: 0.07 });
      const width = measure(pill).w;
      if (width > INNER) pill.size = Math.floor((size * (INNER - pill.padX * 2)) / (width - pill.padX * 2));
      layers.push(pill);
      y = drop(pill, y + px(18), "center");
    }
    return { layers, bottom: y };
  };
}

function endText(slide: Slide, colors: Colors, top: number): (scale: number) => Laid {
  return (scale) => {
    const px = (value: number) => Math.round(value * scale);
    const lines: ChildLayer[] = [headline(slide.title, px(96), colors.ink, "center")];
    if (slide.subtitle) lines.push(text("Subtitle", slide.subtitle, { size: px(42), weight: 600, color: colors.soft, align: "center" }));
    if (slide.body) lines.push(text("Body", slide.body, { size: px(35), color: colors.ink, align: "center", lineHeight: 1.75, maxWidth: INNER - 40 }));
    const header = stack("Text", lines, px(14), "center");
    const layers: Layer[] = [header];
    let y = drop(header, top, "center");
    if (slide.cta) {
      const size = px(42);
      const label = text("Button text", slide.cta, { size, weight: 700, color: colors.onPill, fixedWidth: false, align: "center", lineHeight: 1.4, padX: px(34), shiftY: 0.07 });
      const icon = picture("Button arrow", chevron(colors.onPill, colors.pill, "left"), { x: 0, y: 0, w: px(68), h: px(68) }, { x: 0, y: 0 });
      const button = stack("Button", [icon, label], px(14), "center", { direction: "row", padding: px(17), fill: colors.pill, radius: 200 });
      layers.push(button);
      y = drop(button, y + px(40), "center");
    }
    return { layers, bottom: y };
  };
}

/** Two cards side by side. Both use the same text size and photo height, so they compare fairly. */
function compareCards(slide: Slide, colors: Colors, area: Box, problems: string[], photo: number): Layer[] {
  const sides = slide.sides ?? [
    { title: "", points: [] },
    { title: "", points: [] },
  ];
  const gap = 28;
  const pad = 32;
  const w = (area.w - gap) / 2;
  const photoHeight = photo ? photo + 12 : 0;
  const top = area.y + photoHeight;

  const lay = (scale: number): Laid => {
    const px = (value: number) => Math.round(value * scale);
    let bottom = 0;
    const layers = sides.flatMap((side, index) => {
      const right = index === 0 ? area.x + area.w - pad : area.x + w - pad;
      const orange = colors.accent === "#ffffff";
      const color = side.mark !== "cross" ? colors.accent : orange ? "#8a3000" : "#6f737b";
      const sign = orange && side.mark === "check" ? colors.onPill : "#ffffff";
      const iconSize = 52;
      const inset = side.mark ? iconSize + 16 : 0;
      const title = headline(side.title, px(54), colors.ink, "right", w - pad * 2 - inset);
      const titleTop = top + pad - 6;
      const titleBottom = drop(title, titleTop, "right", right - inset);
      const points = side.points.map((point, at) =>
        text(`Point ${at + 1}`, point, { size: px(37), color: colors.ink, lineHeight: 1.5, maxWidth: w - pad * 2, marker: { text: "•", color: orange ? colors.ink : color } }),
      );
      const list = stack(`${side.title} points`, points, px(14), "end");
      bottom = Math.max(bottom, drop(list, titleBottom + px(16), "right", right));
      const icon = side.mark
        ? [picture("Mark", verdict(side.mark, color, sign), { x: right - iconSize, y: (titleTop + titleBottom) / 2 - iconSize / 2, w: iconSize, h: iconSize })]
        : [];
      return [...icon, title, list];
    });
    return { layers, bottom };
  };
  const laid = fitText(lay, area.y + area.h - pad, problems, {
    smallest: photo > COMPARE_HEIGHTS.at(-1)! ? 0.92 : 0.72,
    largest: photo ? 1 : 1.24,
  });
  const height = Math.min(area.h, laid.bottom + pad + 8 - area.y);

  const cards = sides.flatMap((side, index): Layer[] => {
    const x = index === 0 ? area.x + w + gap : area.x;
    const card = box(`Card ${index + 1}`, { x, y: area.y, w, h: height }, colors.panel, 20);
    if (!photoHeight) return [card];
    const zone = { x: x + 12, y: area.y + 12, w: w - 24, h: photoHeight - 12 };
    return [card, side.image ? picture(`${PLACEHOLDER} ${index + 1}`, side.image.src, zone, { radius: 12, svgColors: undefined }) : emptyZone(zone, colors.ink)];
  });
  return [...cards, ...laid.layers];
}

/** Width of a photo inside a comparison card, and the heights to try: the tallest that leaves room for the text wins. */
export const COMPARE_WIDTH = (INNER - 28) / 2 - 24;
export const COMPARE_HEIGHTS = [500, 440, 380, 320, 260, 200];

export function buildSlide(input: Slide, options: { placeholders?: boolean; comparePhoto?: number } = {}): Built {
  const slide: Slide = { ...input, theme: input.theme ?? DEFAULT_THEME[input.template] };
  const colors = THEMES[slide.theme!];
  const format = formatById(slide.template === "reel" ? "ig-story" : "ig-portrait");
  const H = format.h;
  const problems: string[] = [];
  const hasPicture = !!slide.image || !!options.placeholders;

  let laid: Laid;
  let zoneBottom = H - 120;
  let extra: Layer[] = [];
  if (slide.template === "reel") {
    // Instagram shows only the middle of a reel cover in the profile grid (3:4) and the feed (4:5),
    // so everything stays between y = 285 and y = 1635.
    laid = fitText(coverText(slide, colors, 400), 800, problems);
    zoneBottom = 1500;
    const h = 46;
    const w = (LOCKUP.w / LOCKUP.h) * h;
    extra = [picture("Logo", lockupUrl(), { x: (W - w) / 2, y: 1555, w, h }, { svgColors: "single", tint: colors.ink })];
  } else if (slide.template === "cover") {
    laid = fitText(coverText(slide, colors, 150), hasPicture ? 590 : 1150, problems);
    extra = footer(slide, colors, H);
  } else if (slide.template === "end") {
    const mark = (name: string, area: Box, opacity: number) => picture(name, markUrl(), area, { svgColors: "single", tint: colors.ink, opacity });
    extra = [mark("Pattern", { x: -70, y: -120, w: 460, h: 294 }, colors.ghost), mark("Mark", { x: EDGE, y: 84, w: 100, h: 64 }, 1), ...footer(slide, colors, H)];
    laid = hasPicture
      ? fitText(endText(slide, colors, slide.body ? 200 : 270), 800, problems)
      : settle(fitText(endText(slide, colors, 230), 1150, problems, { largest: 1.2 }), 1150);
  } else if (slide.template === "compare") {
    const header = fitText(contentText({ ...slide, points: undefined, note: undefined, heading: undefined, conclusion: undefined }, colors, 130), 440, problems);
    const start = header.bottom + 40;
    laid = { layers: [...header.layers, ...compareCards(slide, colors, { x: EDGE, y: start, w: INNER, h: H - 136 - start }, problems, options.comparePhoto ?? 0)], bottom: start };
    extra = footer(slide, colors, H);
  } else {
    laid = hasPicture
      ? fitText(contentText(slide, colors, 140), 820, problems)
      : settle(fitText(contentText(slide, colors, 140), 1190, problems, { largest: 1.2 }), 1190);
    extra = footer(slide, colors, H);
  }

  const zone: Box = { x: 40, y: laid.bottom + GAP, w: W - 80, h: zoneBottom - laid.bottom - GAP };
  const photo = slide.template === "compare" ? { layers: [], background: colors.base, subject: null } : scene(slide, colors, zone, H);
  if (!slide.image && options.placeholders && slide.template !== "compare") photo.layers = [emptyZone({ ...zone, x: EDGE, w: INNER }, colors.ink)];
  if (photo.subject && photo.subject.y < laid.bottom) problems.push("The text covers the subject of the photo.");

  const now = Date.now();
  const doc: DesignDoc = {
    version: 1,
    id: uid(),
    title: slide.title,
    width: W,
    height: H,
    formatId: format.id,
    background: { kind: "solid", color: photo.background, color2: photo.background, angle: 180, image: null, dim: 0 },
    layers: [...photo.layers, ...(slide.number ? ghostNumber(slide.number, colors) : []), ...extra, ...laid.layers],
    folderId: null,
    createdAt: now,
    updatedAt: now,
  };
  return { doc, problems, ...(slide.template !== "compare" && { zone: { x: 0, y: zone.y, w: W, h: zone.h } }) };
}
