import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { contentBounds, coversCanvas, isEmptySlot, placeInside, tuckBehind, type BoxOf } from "./board.ts";
import { checkDesign } from "./check.ts";
import { assetPath, assetPathsOf, packDesigns, parseLoose, sameDesign, unpackDucky, withAssetPaths, withPictures } from "./ducky-file.ts";
import { readZip, writeZip } from "./zip.ts";
import { checkPost, isPostFile, postFolderId, postSlideId } from "./kardano/post-file.ts";
import { clampPan, fitBounds, type View } from "./geometry.ts";
import { iconDataUrl, imageSources, paintedSource } from "./images.ts";
import { placePhoto } from "./kardano/place.ts";
import { exportFileName } from "./names.ts";
import type { DesignDoc, ImageLayer, ProjectRecord, ShapeLayer } from "./types.ts";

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
  for (const raw of [null, design({ width: -5 }), design({ height: "1080" }), design({ width: 1e6 }), design({ layers: {} }), design({ version: 2 })]) {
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

/* ---------- .ducky files: zip packages, assets, links and SVG markup ---------- */

const PNG = `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]).toString("base64")}`;
const STAR = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M0 0h9v9z" fill="#f00"/></svg>';
const encode = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
const record = (patch: object = {}) => ({ ...design(), thumb: "data:image/png;base64,AA", folderId: null, createdAt: 1, updatedAt: 2, ...patch }) as unknown as ProjectRecord;
const layersOf = (unpacked: Awaited<ReturnType<typeof unpackDucky>>) => ((unpacked!.raw as { projects: { layers: Record<string, unknown>[] }[] }).projects[0]!.layers);

test("a design with pictures is exported as a zip that stores each picture once", async () => {
  const project = record({ background: { image: PNG }, layers: [{ id: "a", type: "image", src: PNG, width: 10 }, { id: "b", type: "group", children: [{ id: "c", type: "image", src: PNG, width: 5 }] }] });
  const { data, zipped } = await packDesigns([project], []);
  assert.ok(zipped);
  const files = await readZip(data);
  assert.deepEqual([...files.keys()].filter((name) => name.startsWith("assets/")).length, 1);
  const json = JSON.parse(new TextDecoder().decode(files.get("ducky.json")));
  assert.equal(json.projects[0].thumb, undefined);
  assert.match(json.projects[0].layers[0].src, /^assets\/[\da-f]+\.png$/);
  const back = await unpackDucky(data);
  assert.deepEqual(back!.missing, []);
  const restored = (back!.raw as { projects: ProjectRecord[] }).projects[0]!;
  assert.equal(restored.background.image, PNG);
  assert.equal((restored.layers[1] as unknown as { children: ImageLayer[] }).children[0]!.src, PNG);
});

test("a design without pictures stays readable JSON", async () => {
  const { data, zipped } = await packDesigns([record({ layers: [{ id: "t", type: "text", text: "Hi" }] })], []);
  assert.equal(zipped, false);
  assert.equal(JSON.parse(new TextDecoder().decode(data)).projects[0].layers[0].text, "Hi");
});

test("stored designs keep asset paths and get their pictures back", async () => {
  const doc = design({ layers: [{ id: "a", type: "image", src: PNG, width: 10 }] });
  const { design: stored, assets } = await withAssetPaths(doc);
  const path = [...assets.keys()][0]!;
  assert.equal((stored as { layers: ImageLayer[] }).layers[0]!.src, path);
  assert.deepEqual(assetPathsOf(stored), [path]);
  assert.deepEqual(withPictures(stored, assets), doc);
  assert.equal(await assetPath(PNG), path);
});

test("zips made by other tools: deflated, another JSON name, paths written loosely", async () => {
  const { deflateRawSync } = await import("node:zlib");
  const json = encode({ width: 100, height: 100, layers: [{ type: "image", src: "./Assets/Photo.PNG", width: 50 }] });
  const zip = writeZip([{ name: "design.json", data: deflateRawSync(json) }, { name: "assets/photo.png", data: Buffer.from(PNG.split(",")[1]!, "base64") }]);
  // Mark the first entry as deflated (method 8) in its local and central headers.
  const view = new DataView(zip.buffer);
  view.setUint16(8, 8, true);
  for (let at = 0; at < zip.length - 4; at += 1) if (view.getUint32(at, true) === 0x02014b50) {
    view.setUint16(at + 10, 8, true);
    break;
  }
  const unpacked = await unpackDucky(zip);
  assert.deepEqual(unpacked!.missing, []);
  assert.equal(((unpacked!.raw as { layers: ImageLayer[] }).layers[0]!).src, PNG);
});

test("SVG markup becomes a picture that keeps its colors", async () => {
  const unpacked = await unpackDucky(encode({ projects: [design({ layers: [{ type: "image", src: STAR, width: 40 }, { type: "image", src: iconDataUrl("<path/>"), width: 40 }] })] }));
  const [markup, embedded] = layersOf(unpacked);
  assert.match(String(markup!.src), /^data:image\/svg\+xml/);
  assert.equal(markup!.svgColors, "original");
  assert.equal(embedded!.svgColors, undefined);
});

test("links are downloaded; a picture that can't be read leaves a frame of the same size", async () => {
  const asked: string[] = [];
  const fetchImage = async (url: string) => {
    asked.push(url);
    if (url.endsWith("bad.jpg")) throw new Error("404");
    return PNG;
  };
  const raw = { projects: [design({ background: { image: "https://x.test/bad.jpg" }, layers: [
    { type: "image", src: "https://x.test/ok.png", width: 40 },
    { type: "image", src: "https://x.test/ok.png", width: 40 },
    { type: "image", src: "assets/none.png", width: 300, height: 200, radius: 12, x: 5 },
  ] })] };
  const unpacked = await unpackDucky(encode(raw), { fetchImage });
  assert.deepEqual(asked.sort(), ["https://x.test/bad.jpg", "https://x.test/ok.png"]);
  assert.equal(unpacked!.downloaded, 1);
  assert.deepEqual(unpacked!.missing.sort(), ["assets/none.png", "https://x.test/bad.jpg"]);
  const layers = layersOf(unpacked);
  assert.equal(layers[0]!.src, PNG);
  assert.equal(layers[2]!.type, "shape");
  assert.equal(layers[2]!.width, 300);
  assert.equal(layers[2]!.height, 200);
  assert.equal(layers[2]!.x, 5);
  const doc = ok((unpacked!.raw as { projects: unknown[] }).projects[0]);
  assert.equal(doc.background.image, null);
});

test("a design without an id gets one", () => {
  const { doc } = checkDesign({ width: 100, height: 100, layers: [] });
  assert.ok(doc && doc.id.length > 0);
});

/* ---------- post files ---------- */

test("a post file's pictures are read, and a slide whose picture fails is laid out without it", async () => {
  const raw = {
    title: "Battery",
    slides: [
      { template: "cover", title: "Cover", image: "https://x.test/ok.jpg" },
      { template: "content", title: "Two", image: { url: "https://x.test/bad.jpg", subject: [0.1, 0.2, 0.8, 0.9] } },
      { template: "compare", title: "Three", sides: [{ title: "A", points: ["a"], image: { file: "assets/a.png", subject: [0, 0, 1, 1] } }, { title: "B", points: ["b"] }] },
    ],
  };
  const zip = writeZip([{ name: "post.json", data: encode(raw) }, { name: "assets/a.png", data: Buffer.from(PNG.split(",")[1]!, "base64") }]);
  const unpacked = await unpackDucky(zip, { fetchImage: async (url) => (url.endsWith("ok.jpg") ? PNG : Promise.reject(new Error("404"))) });
  assert.deepEqual(unpacked!.missing, ["https://x.test/bad.jpg"]);
  const { post, problems } = checkPost(unpacked!.raw, "file");
  assert.deepEqual(problems, []);
  assert.equal(post.title, "Battery");
  assert.deepEqual(post.slides[0]!.image, { src: PNG, subject: undefined });
  assert.equal(post.slides[1]!.image, undefined);
  assert.deepEqual(post.slides[2]!.sides![0].image, { src: PNG, subject: [0, 0, 1, 1] });
});

test("a post file that can't be laid out says which slide is wrong", () => {
  assert.throws(() => checkPost({ slides: [] }), /no slides/);
  assert.throws(() => checkPost({ slides: [{ template: "cover", title: "A" }, { template: "poster", title: "B" }] }), /Slide 2: "template"/);
  assert.throws(() => checkPost({ slides: [{ template: "content" }] }), /Slide 1: a title/);
  assert.throws(() => checkPost({ slides: [{ template: "compare", title: "A", sides: [] }] }), /two sides/);
  const { post, problems } = checkPost({ slides: [{ template: "end", title: "  Bye ", theme: "neon", points: ["", "x"] }] }, "fallback");
  const long = checkPost({ slides: [{ template: "content", title: "T", body: "word ".repeat(200) }] });
  assert.ok(long.post.slides[0]!.body!.endsWith("word…"));
  assert.match(long.problems[0]!, /Slide 1: some text was too long/);
  assert.equal(post.title, "fallback");
  assert.deepEqual(post.slides[0], { template: "end", title: "Bye", points: ["x"] });
  assert.equal(problems.length, 1);
  assert.equal(isPostFile({ projects: [] }), false);
});

test("files copied from a chat are read: fences, words around the JSON, UTF-16", async () => {
  const json = JSON.stringify({ slides: [{ template: "cover", title: "A" }] });
  assert.deepEqual(parseLoose("Here it is:\n```json\n" + json + "\n```\nEnjoy!"), JSON.parse(json));
  assert.deepEqual(parseLoose(`Sure! ${json} Hope it helps.`), JSON.parse(json));
  assert.equal(parseLoose("no json here"), undefined);
  const utf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(json, "utf16le")]);
  assert.deepEqual((await unpackDucky(new Uint8Array(utf16)))!.raw, JSON.parse(json));
});

/* ---------- ids and versions ---------- */

test("a post keeps the same ids every time it is imported", () => {
  const one = checkPost({ title: "Oil", slides: [{ template: "cover", title: "A" }] }).post;
  const two = checkPost({ title: "Oil", slides: [{ template: "cover", title: "Changed text" }] }).post;
  assert.equal(one.id, two.id);
  assert.notEqual(one.id, checkPost({ title: "Other", slides: [{ template: "cover", title: "A" }] }).post.id);
  assert.equal(checkPost({ id: "My Post 1!", title: "Oil", slides: [{ template: "cover", title: "A" }] }).post.id, "post-my-post-1");
  assert.equal(postFolderId(one), one.id);
  assert.equal(postSlideId(one, 0), `${one.id}-01`);
  assert.equal(postSlideId(one, 11), `${one.id}-12`);
});

test("copies of a design are the same when only times, thumbnail, folder or layer ids differ", () => {
  const a = ok(design({ layers: [{ id: "a", type: "text", text: "Hi" }] }));
  const b = { ...ok(design({ layers: [{ id: "b", type: "text", text: "Hi" }] })), updatedAt: 99, createdAt: 5, folderId: "f", thumb: "x" };
  assert.ok(sameDesign(a, b));
  assert.equal(sameDesign(a, ok(design({ layers: [{ id: "a", type: "text", text: "Hello" }] }))), false);
});
