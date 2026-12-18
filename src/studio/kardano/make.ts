/**
 * Lays out post slides with Kardano's templates, in a browser: text is measured with the real
 * fonts and photos are looked at to choose where they go. Used by import in the app and by
 * `npm run post` (page.ts).
 */
import { checkDesign } from "@/studio/check";
import { FONT_FAMILIES, loadFonts } from "@/studio/fonts";
import { loadImages, whenDecoded, getImage } from "@/studio/images";
import { postFolderId, postSlideId, type PostPicture, type PostSlide, type Post } from "@/studio/kardano/post-file";
import { buildSlide, COMPARE_HEIGHTS, COMPARE_WIDTH, DEFAULT_THEME, THEMES, type Side, type Slide, type Theme } from "@/studio/kardano/posts";
import type { Box, Photo } from "@/studio/kardano/place";
import type { DesignDoc, Folder } from "@/studio/types";

type RawPhoto = PostPicture;
type RawSlide = PostSlide;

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

let fonts: Promise<void> | undefined;
const ready = () =>
  (fonts ??= loadFonts(
    FONT_FAMILIES.filter((family) => ["Morabba", "IRANSans", "Satoshi"].includes(family.name)).flatMap((family) =>
      family.weights.map((weight) => ({ font: family.name, weight })),
    ),
  ));

/** One slide as a design, and anything that needs a person's attention (e.g. text that didn't fit). */
export async function makeSlide(raw: RawSlide, placeholders = false): Promise<{ doc: DesignDoc; problems: string[]; zone?: Box }> {
  await ready();
  const withPhotos = raw.template === "compare" && (placeholders || raw.sides?.some((side) => side.image));
  let built = await build(raw, placeholders, withPhotos ? COMPARE_HEIGHTS[0] : 0);
  for (const height of withPhotos ? COMPARE_HEIGHTS.slice(1) : []) {
    if (built.problems.length === 0) break;
    built = await build(raw, placeholders, height);
  }
  const { doc, problems, zone } = built;
  const checked = checkDesign(JSON.parse(JSON.stringify(doc)));
  return { doc, problems: [...problems, ...checked.problems], zone };
}

/** The space a slide keeps for its picture, laid out as it will be once it has one. Null on a comparison. */
export async function pictureArea(raw: RawSlide): Promise<Box | null> {
  const { zone } = await makeSlide({ ...raw, image: undefined }, true);
  return zone ?? null;
}

/** A whole post as Ducky designs, all in one folder named after the post, in slide order. */
export async function makePost(post: Post): Promise<{ folders: Folder[]; projects: DesignDoc[]; problems: string[] }> {
  // Fixed ids: importing the same post again updates its folder and slides instead of adding copies.
  const folder: Folder = { id: postFolderId(post), name: post.title.slice(0, 40), createdAt: Date.now() };
  const projects: DesignDoc[] = [];
  const problems: string[] = [];
  for (const [index, slide] of post.slides.entries()) {
    const made = await makeSlide(slide);
    problems.push(...made.problems.map((problem) => `Slide ${index + 1}: ${problem}`));
    const number = String(index + 1).padStart(2, "0");
    // Newest first in the app, so later slides get an earlier time and the order stays right.
    const time = Date.now() - index * 1000;
    projects.push({ ...made.doc, id: postSlideId(post, index), title: `${number} ${made.doc.title}`.slice(0, 80), folderId: folder.id, createdAt: time, updatedAt: time });
  }
  return { folders: [folder], projects, problems };
}
