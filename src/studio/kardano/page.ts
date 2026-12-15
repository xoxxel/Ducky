/** Browser side of `scripts/make-post.mjs`: fills templates, then draws them with the app's own renderer. */
import { checkDesign } from "@/studio/check";
import { exportPng } from "@/studio/export";
import { FONT_FAMILIES, loadFonts } from "@/studio/fonts";
import { loadImages, whenDecoded, getImage } from "@/studio/images";
import { buildSlide, COMPARE_HEIGHTS, COMPARE_WIDTH, DEFAULT_THEME, THEMES, type Side, type Slide, type Theme } from "@/studio/kardano/posts";
import type { Photo } from "@/studio/kardano/place";
import { renderThumb } from "@/studio/render";

/** A photo as written in a post file, with its file already read into a data URL. */
type RawPhoto = { src: string; subject?: [number, number, number, number] };
type RawSlide = Omit<Slide, "image" | "sides"> & { image?: RawPhoto; sides?: [Omit<Side, "image"> & { image?: RawPhoto }, Omit<Side, "image"> & { image?: RawPhoto }] };

const MAX_EDGE = 2400;

async function draw(src: string, crop?: { ratio: number; subject: Photo["subject"] }) {
  await whenDecoded(src);
  const image = getImage(src);
  if (!image?.naturalWidth) throw new Error("A picture could not be read.");
  let [sx, sy, sw, sh] = [0, 0, image.naturalWidth, image.naturalHeight];
  if (crop) {
    // The largest area of the wanted shape, centered on the subject.
    const [left, top, right, bottom] = crop.subject;
    sw = Math.min(image.naturalWidth, image.naturalHeight * crop.ratio);
    sh = sw / crop.ratio;
    sx = Math.min(image.naturalWidth - sw, Math.max(0, ((left + right) / 2) * image.naturalWidth - sw / 2));
    sy = Math.min(image.naturalHeight - sh, Math.max(0, ((top + bottom) / 2) * image.naturalHeight - sh / 2));
  }
  const scale = Math.min(1, MAX_EDGE / Math.max(sw, sh));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(sw * scale);
  canvas.height = Math.round(sh * scale);
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(image, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  return { canvas, ctx };
}

type Rgba = [number, number, number, number];

/** Average color of an area, and how far its pixels stray from it. */
function average(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): { mean: Rgba; spread: number } {
  const { data } = ctx.getImageData(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
  const count = data.length / 4;
  const mean: Rgba = [0, 0, 0, 0];
  for (let at = 0; at < data.length; at += 1) mean[at % 4]! += data[at]! / count;
  let strays = 0;
  for (let at = 0; at < data.length; at += 4) {
    if (Math.max(Math.abs(data[at]! - mean[0]), Math.abs(data[at + 1]! - mean[1]), Math.abs(data[at + 2]! - mean[2])) > 12) strays += 1;
  }
  return { mean, spread: strays / count };
}

const hex = (color: Rgba) => `#${color.slice(0, 3).map((value) => Math.round(value).toString(16).padStart(2, "0")).join("")}`;

/** White text needs a dark or orange background and dark text a light one; anything else falls back. */
function suits([r, g, b]: Rgba, theme: Theme): boolean {
  const light = (r * 299 + g * 587 + b * 114) / 1000;
  if (theme === "light") return light > 205;
  if (theme === "dark") return light < 62;
  return r > 165 && g < 135 && b < 90;
}

async function readPhoto(raw: RawPhoto, theme: Theme, crop?: number): Promise<Photo> {
  const subject = raw.subject ?? [0.1, 0.1, 0.9, 0.9];
  const { canvas, ctx } = await draw(raw.src, crop ? { ratio: crop, subject } : undefined);
  const { width, height } = canvas;
  const strip = Math.max(1, Math.round(height * 0.01));

  /** Color of the top or bottom edge, taken beside the subject where there is room. */
  const edge = (y: number): Rgba => {
    const gaps = [
      { x: 0, w: subject[0] * width },
      { x: subject[2] * width, w: (1 - subject[2]) * width },
    ].sort((one, two) => two.w - one.w);
    const side = gaps[0]!;
    return side.w > width * 0.06 ? average(ctx, side.x, y, side.w, strip).mean : average(ctx, 0, y, width, strip).mean;
  };
  const sides = [
    average(ctx, 0, 0, width, strip),
    average(ctx, 0, height - strip, width, strip),
    average(ctx, 0, 0, strip, height),
    average(ctx, width - strip, 0, strip, height),
  ];
  const cutout = sides.every((side) => side.mean[3] < 128);
  const first = sides[0]!.mean;
  const same = sides.every((side) => side.spread < 0.04 && [0, 1, 2].every((at) => Math.abs(side.mean[at]! - first[at]!) < 8));
  const top = cutout || !suits(edge(0), theme) ? THEMES[theme].base : hex(edge(0));
  const floor = edge(height - strip);
  return {
    src: cutout ? canvas.toDataURL("image/png") : canvas.toDataURL("image/jpeg", 0.92),
    width,
    height,
    subject,
    top,
    bottom: suits(floor, theme) ? hex(floor) : top,
    plain: cutout || (same && suits(first, theme)),
  };
}

async function toSlide(raw: RawSlide, compareHeight: number): Promise<Slide> {
  const theme = raw.theme ?? DEFAULT_THEME[raw.template];
  const image = raw.image ? await readPhoto(raw.image, theme) : undefined;
  const ratio = COMPARE_WIDTH / (compareHeight || 1);
  const sides = raw.sides
    ? ((await Promise.all(raw.sides.map(async (side) => ({ ...side, image: side.image ? await readPhoto(side.image, theme, ratio) : undefined })))) as [Side, Side])
    : undefined;
  return { ...raw, image, sides };
}

/** Builds twice: picture heights are only known once they are loaded. */
async function build(raw: RawSlide, placeholders: boolean, comparePhoto = 0) {
  const slide = await toSlide(raw, comparePhoto);
  await loadImages(buildSlide(slide, { placeholders, comparePhoto }).doc);
  return buildSlide(slide, { placeholders, comparePhoto });
}

async function base64(blob: Blob): Promise<string> {
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
  return url.slice(url.indexOf(",") + 1);
}

const ready = loadFonts(
  FONT_FAMILIES.filter((family) => ["Morabba", "IRANSans", "Satoshi"].includes(family.name)).flatMap((family) =>
    family.weights.map((weight) => ({ font: family.name, weight })),
  ),
);

async function make(raw: RawSlide, scale: number, placeholders = false) {
  await ready;
  const withPhotos = raw.template === "compare" && (placeholders || raw.sides?.some((side) => side.image));
  let built = await build(raw, placeholders, withPhotos ? COMPARE_HEIGHTS[0] : 0);
  for (const height of withPhotos ? COMPARE_HEIGHTS.slice(1) : []) {
    if (built.problems.length === 0) break;
    built = await build(raw, placeholders, height);
  }
  const { doc, problems } = built;
  const checked = checkDesign(JSON.parse(JSON.stringify(doc)));
  const png = await base64(await exportPng(doc, scale));
  return { doc, problems: [...problems, ...checked.problems], png, thumb: renderThumb(doc) };
}

(window as unknown as { duckyMake: typeof make }).duckyMake = make;
