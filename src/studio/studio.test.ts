import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { checkDesign } from "./check.ts";
import { iconDataUrl, imageSources, paintedSource } from "./images.ts";
import { placePhoto } from "./kardano/place.ts";
import { exportFileName } from "./names.ts";
import type { DesignDoc, ImageLayer } from "./types.ts";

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
