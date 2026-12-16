import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { contentBounds, coversCanvas, isEmptySlot, placeInside, tuckBehind, type BoxOf } from "./board.ts";
import { checkDesign } from "./check.ts";
import { clampPan, fitBounds, type View } from "./geometry.ts";
import { iconDataUrl, imageSources, paintedSource } from "./images.ts";
import { placePhoto } from "./kardano/place.ts";
import { exportFileName } from "./names.ts";
import type { DesignDoc, ImageLayer, ShapeLayer } from "./types.ts";

const PHOTO = "data:image/jpeg;base64,AAAA";
const icon = { id: "i", type: "image", src: iconDataUrl("<path d='M0 0h9'/>"), width: 100, svgColors: "single", tint: "#ff8a3d" };
const design = (patch: object = {}) => ({ version: 1, id: "d", title: "T", width: 1080, height: 1350, layers: [], ...patch });

function ok(raw: unknown): DesignDoc {
  const { doc, problems } = checkDesign(raw);
  assert.ok(doc);
  assert.deepEqual(problems, []);
  return doc;
}

test("pictures inside blocks and recolored icons are waited for", () => {
  const doc = ok(design({ background: { image: PHOTO }, layers: [{ id: "g", type: "group", children: [icon] }] }));
  const painted = paintedSource(icon as unknown as ImageLayer);
  assert.notEqual(painted, icon.src);
  assert.deepEqual(new Set(imageSources(doc)), new Set([PHOTO, icon.src, painted]));
});

test("an SVG in its original colors is loaded once", () => {
  const doc = ok(design({ layers: [{ ...icon, svgColors: "original" }] }));
  assert.deepEqual(imageSources(doc), [icon.src]);
});

test("export names keep Persian titles", () => {
  assert.equal(exportFileName({ title: "تخفیف تابستانه!", width: 1080, height: 1350 }, 2), "ducky-تخفیف-تابستانه-2160x2700.png");
  assert.equal(exportFileName({ title: "  ", width: 10, height: 10 }, 1), "ducky-post-10x10.png");
});

test("a design that can't be drawn is refused", () => {
  for (const raw of [null, design({ width: -5 }), design({ height: "1080" }), design({ width: 1e6 }), design({ layers: {} }), design({ id: "" }), design({ version: 2 })]) {
    const result = checkDesign(raw);
    assert.equal(result.doc, null);
    assert.equal(result.problems.length, 1);
  }
});

test("unsupported layers are left out and reported", () => {
  const { doc, problems } = checkDesign(
    design({
      layers: [
        { type: "video" },
        null,
        { type: "image", src: "https://example.com/a.png" },
        { type: "group", children: [{ type: "group", children: [] }, { type: "text", text: "سلام" }] },
      ],
    }),
  );
  assert.equal(doc?.layers.length, 1);
  const group = doc?.layers[0];
  assert.equal(group?.type === "group" && group.children.length, 1);
  assert.equal(problems.length, 4);
});

test("wrong values are repaired and missing ones get defaults", () => {
  const { doc, problems } = checkDesign(design({ layers: [{ type: "text", text: "a", font: "Comic", size: "big", opacity: 4 }] }));
  const layer = doc?.layers[0];
  assert.ok(layer?.type === "text");
  assert.equal(layer.font, "IRANSans");
  assert.equal(layer.opacity, 1);
  assert.equal(layer.x, 540);
  assert.ok(layer.size > 0);
  assert.equal(problems.length, 3);
});

test("a valid design comes back unchanged, and repeated ids are made unique", () => {
  const first = ok(design({ layers: [icon, icon] }));
  assert.notEqual(first.layers[0]?.id, first.layers[1]?.id);
  assert.deepEqual(ok(structuredClone(first)), first);
});

test("a photo's subject stays in its zone and the photo leaves no gap", () => {
  const canvas = { w: 1080, h: 1350 };
  const zone = { x: 40, y: 600, w: 1000, h: 620 };
  const full = { width: 2000, height: 2500, subject: [0.25, 0.5, 0.75, 0.9] as [number, number, number, number] };
  const { photo, subject } = placePhoto(full, zone, canvas);
  assert.ok(subject.y >= zone.y && subject.y + subject.h <= zone.y + zone.h + 1);
  assert.ok(photo.x <= 0 && photo.x + photo.w >= canvas.w);

  // Too tall to fit: never above the zone, so never under the text.
  const tall = placePhoto({ width: 1000, height: 1400, subject: [0, 0.1, 1, 1] }, zone, canvas);
  assert.equal(Math.round(tall.subject.y), zone.y);

  // On a plain background the whole subject fits.
  const plain = placePhoto({ width: 1000, height: 1400, subject: [0, 0.1, 1, 1], plain: true }, zone, canvas);
  assert.ok(plain.subject.y >= zone.y - 1 && plain.subject.y + plain.subject.h <= zone.y + zone.h + 1);
});

test("the app's Kardano templates are valid designs", () => {
  const templates = JSON.parse(readFileSync(new URL("./kardano/templates.json", import.meta.url), "utf8")) as { id: string; doc: unknown }[];
  assert.equal(templates.length, 6);
  for (const { doc } of templates) ok(doc);
});

/* ---------- Beside the design ---------- */

const boxOf: BoxOf = (layer) =>
  layer.type === "image" ? { w: layer.width, h: layer.height ?? layer.width * (layer.src === PHOTO ? 1.25 : 1) } : layer.type === "shape" ? { w: layer.width, h: layer.height } : { w: 400, h: 100 };
const SLOT = iconDataUrl("<path d='M0 0h9'/>");
const image = (id: string, patch: object = {}) => ({ id, type: "image", name: id, src: PHOTO, x: 540, y: 675, width: 1080, height: 1350, ...patch });
const slot = (id: string, patch: object = {}) => image(id, { name: "Picture", src: SLOT, width: 438, height: undefined, ...patch });
const ids = (doc: DesignDoc) => doc.layers.map((layer) => layer.id + (layer.loose ? "~" : ""));
const get = (doc: DesignDoc, id: string) => doc.layers.find((layer) => layer.id === id) as ImageLayer;

test("a picture as large as the design goes behind it, in the empty slot's place", () => {
  const doc = ok(design({ layers: [{ id: "bg", type: "shape" }, slot("s"), { id: "t", type: "text" }, image("new", { loose: true, x: 1800, y: 700 })] }));
  assert.equal(placeInside(doc, "new", boxOf), "new");
  assert.deepEqual(ids(doc), ["bg", "new", "t"]);
  assert.deepEqual([get(doc, "new").x, get(doc, "new").y, get(doc, "new").width], [540, 675, 1080]);
  assert.ok(coversCanvas(doc, get(doc, "new"), boxOf));
});

test("while it is dragged in, a large picture already shows behind the text", () => {
  const doc = ok(design({ layers: [image("old"), slot("s"), { id: "t", type: "text" }, image("new"), image("small", { width: 200, height: 200 })] }));
  tuckBehind(doc, "new", boxOf);
  tuckBehind(doc, "small", boxOf);
  assert.deepEqual(ids(doc), ["old", "s", "new", "t", "small"]);
});

test("a second one changes places with the first, so neither is lost", () => {
  const doc = ok(design({ layers: [image("old"), { id: "t", type: "text" }, image("new", { loose: true, x: 1800, y: 700 })] }));
  placeInside(doc, "new", boxOf, { at: { x: 500, y: 500 }, from: { x: 1800, y: 700 } });
  assert.deepEqual(ids(doc), ["new", "t", "old~"]);
  assert.deepEqual([get(doc, "old").x, get(doc, "old").y], [1800, 700]);
});

test("a large picture of another shape is cut to the design, not stretched", () => {
  const doc = ok(design({ layers: [image("new", { loose: true, width: 1200, height: 1200 })] }));
  placeInside(doc, "new", boxOf);
  assert.deepEqual([get(doc, "new").width, get(doc, "new").height], [1080, 1350]);
});

test("a small picture fills the frame it is dropped on and keeps the frame's size", () => {
  const layers = [slot("a", { x: 800 }), slot("b", { x: 280 }), image("new", { loose: true, width: 438, height: 500 })];
  const dropped = ok(design({ layers }));
  assert.equal(placeInside(dropped, "new", boxOf, { at: { x: 280, y: 675 }, from: { x: 1500, y: 0 } }), "b");
  assert.deepEqual(ids(dropped), ["a", "b"]);
  assert.deepEqual([get(dropped, "b").src, get(dropped, "b").x, get(dropped, "b").width, get(dropped, "b").height], [PHOTO, 280, 438, 438]);
  assert.ok(!isEmptySlot(get(dropped, "b")) && isEmptySlot(get(dropped, "a")));

  const button = ok(design({ layers }));
  assert.equal(placeInside(button, "new", boxOf), "a");

  // Dropped anywhere else, it stays where it was let go.
  const free = ok(design({ layers: [...layers.slice(0, 2), image("new", { loose: true, width: 438, height: 500, x: 540, y: 100 })] }));
  assert.equal(placeInside(free, "new", boxOf, { at: { x: 540, y: 100 }, from: { x: 1500, y: 0 } }), "new");
  assert.deepEqual([ids(free).at(-1), get(free, "new").y], ["new", 100]);
});

test("other layers can come in too, and loose ones survive a saved file", () => {
  const doc = ok(design({ layers: [{ id: "r", type: "shape", loose: true, x: 2000 }, { id: "t", type: "text" }] }));
  assert.deepEqual(ids(ok(JSON.parse(JSON.stringify(doc)))), ["r~", "t"]);
  placeInside(doc, "r", boxOf);
  assert.deepEqual(ids(doc), ["t", "r"]);
  assert.equal((doc.layers[1] as ShapeLayer).x, 540);
});

test("the view can show and reach everything", () => {
  const doc = ok(design({ layers: [image("new", { loose: true, x: 1080 + 86 + 540 })] }));
  const bounds = contentBounds(doc, boxOf);
  assert.deepEqual([bounds.x, bounds.y, bounds.w, bounds.h], [0, 0, 2246, 1350]);
  const phone = { w: 390, h: 640 };
  const view = fitBounds(phone, doc, bounds);
  const left = phone.w / 2 + view.panX - (doc.width / 2) * view.zoom;
  assert.ok(left >= 0 && left + bounds.w * view.zoom <= phone.w);
  const same = (one: View, two: View) => Math.hypot(one.panX - two.panX, one.panY - two.panY) < 1e-6;
  assert.ok(same(clampPan(view, doc, phone, bounds), view));
  // Zoomed in on the picture beside it, the design itself may be out of sight.
  const close = { zoom: 0.3, panX: -1166 * 0.3, panY: 0 };
  assert.ok(same(clampPan(close, doc, phone, bounds), close));
  assert.ok(!same(clampPan(close, doc, phone), close));
});
