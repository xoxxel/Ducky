/**
 * The space around a design. A layer marked `loose` lies beside the design: the editor shows it
 * whole, exports leave it out. Dragged over the design it becomes part of it and is cut off at its
 * edges; dragged out again it is loose. Pure: the caller measures layers.
 */
import type { DesignDoc, ImageLayer, Layer, Point, Size } from "./types.ts";

export type BoxOf = (layer: Layer) => Size;
/** Left, top, width and height in design units; the design itself starts at 0, 0. */
export type Bounds = { x: number; y: number; w: number; h: number };

export const insideLayers = (doc: DesignDoc): Layer[] => doc.layers.filter((layer) => !layer.loose);
export const looseLayers = (doc: DesignDoc): Layer[] => doc.layers.filter((layer) => layer.loose);

export const isOverDesign = (doc: DesignDoc, point: Point): boolean =>
  point.x >= 0 && point.y >= 0 && point.x <= doc.width && point.y <= doc.height;

/** The drawing a template shows until it gets a real picture. */
export const isEmptySlot = (layer: Layer): layer is ImageLayer =>
  layer.type === "image" && !layer.loose && layer.name === "Picture" && /^data:image\/svg\+xml[;,]/i.test(layer.src);

/** A picture that fills the design has everything else on top of it. */
export function coversCanvas(doc: DesignDoc, layer: Layer, boxOf: BoxOf): boolean {
  if (layer.loose || layer.rotation !== 0 || !doc.layers.some((item) => item.id === layer.id)) return false;
  const { w, h } = boxOf(layer);
  const slack = Math.min(doc.width, doc.height) * 0.01;
  return (
    layer.x - w / 2 <= slack &&
    layer.y - h / 2 <= slack &&
    layer.x + w / 2 >= doc.width - slack &&
    layer.y + h / 2 >= doc.height - slack
  );
}

/** The design together with everything beside it. */
export function contentBounds(doc: DesignDoc, boxOf: BoxOf, extra?: Bounds | null): Bounds {
  const boxes: Bounds[] = [{ x: 0, y: 0, w: doc.width, h: doc.height }];
  for (const layer of looseLayers(doc)) {
    if (layer.hidden) continue;
    const { w, h } = boxOf(layer);
    boxes.push({ x: layer.x - w / 2, y: layer.y - h / 2, w, h });
  }
  if (extra) boxes.push(extra);
  const x = Math.min(...boxes.map((box) => box.x));
  const y = Math.min(...boxes.map((box) => box.y));
  return { x, y, w: Math.max(...boxes.map((box) => box.x + box.w)) - x, h: Math.max(...boxes.map((box) => box.y + box.h)) - y };
}

/** A free place to the right of the design and of whatever already lies there. */
export function spotBeside(doc: DesignDoc, size: Size, boxOf: BoxOf): Bounds {
  const all = contentBounds(doc, boxOf);
  return { x: all.x + all.w + doc.width * 0.08, y: 0, w: size.w, h: size.h };
}

const isCutout = (layer: Layer): boolean => layer.type === "image" && !!layer.ai?.cutout;

/** A picture without a background stands in a frame whole, instead of being cropped to it. */
function standIn(slot: ImageLayer, picture: ImageLayer, boxOf: BoxOf) {
  const frame = boxOf(slot);
  const size = boxOf(picture);
  const factor = Math.min(frame.w / size.w, frame.h / size.h);
  Object.assign(picture, { x: slot.x, y: slot.y, width: picture.width * factor });
  if (picture.height) picture.height *= factor;
}

function fillSlot(slot: ImageLayer, picture: ImageLayer, boxOf: BoxOf) {
  slot.height = boxOf(slot).h;
  slot.src = picture.src;
  slot.ai = picture.ai;
  delete slot.svgColors;
  delete slot.tint;
}

const contains = (layer: Layer, point: Point, boxOf: BoxOf): boolean => {
  const { w, h } = boxOf(layer);
  return Math.abs(point.x - layer.x) <= w / 2 && Math.abs(point.y - layer.y) <= h / 2;
};

const isLarge = (doc: DesignDoc, layer: Layer, size: Size): boolean =>
  layer.type === "image" && !isCutout(layer) && layer.rotation === 0 && size.w >= doc.width * 0.8 && size.h >= doc.height * 0.8;

/** While a large picture is dragged over the design, shows it where it will end up: behind the text. */
export function tuckBehind(doc: DesignDoc, id: string, boxOf: BoxOf) {
  const layer = doc.layers.find((item) => item.id === id);
  if (!layer || !isLarge(doc, layer, boxOf(layer))) return;
  const rest = doc.layers.filter((item) => item.id !== id);
  const under = rest.map((item) => (item.type === "image" && coversCanvas(doc, item, boxOf)) || isEmptySlot(item)).lastIndexOf(true);
  rest.splice(under + 1, 0, layer);
  doc.layers = rest;
}

/**
 * Makes a loose layer part of the design, and returns the id of the layer that now holds it.
 * A picture about as large as the design becomes its backdrop, changing places with the one that
 * was there. A smaller one fills an empty picture frame. `drop` says where it was let go and where
 * it came from; without it (the Place button) a good position is chosen.
 */
export function placeInside(doc: DesignDoc, id: string, boxOf: BoxOf, drop?: { at: Point; from: Point }): string {
  const layer = doc.layers.find((item) => item.id === id);
  if (!layer) return id;
  const from = drop?.from ?? { x: layer.x, y: layer.y };
  const size = boxOf(layer);
  delete layer.loose;
  const rest = doc.layers.filter((item) => item.id !== id);
  const slots = rest.filter(isEmptySlot);

  if (layer.type === "image" && isLarge(doc, layer, size)) {
    const ratio = size.h / size.w;
    layer.x = doc.width / 2;
    layer.y = doc.height / 2;
    layer.width = doc.width;
    if (Math.abs(ratio * doc.width - doc.height) > doc.height * 0.01) layer.height = doc.height;
    else delete layer.height;
    const old = rest.filter((item) => item.type === "image" && !item.locked && !item.hidden && coversCanvas(doc, item, boxOf)).at(-1);
    let at = 0;
    if (old) {
      at = rest.indexOf(old);
      rest.splice(at, 1);
      rest.push(Object.assign(old, { loose: true, x: from.x, y: from.y }));
    } else if (slots.length === 1) {
      at = rest.indexOf(slots[0]!);
      rest.splice(at, 1);
    }
    rest.splice(at, 0, layer);
    doc.layers = rest;
    return id;
  }

  if (layer.type === "image" && !/^data:image\/svg/i.test(layer.src)) {
    const slot = drop ? slots.filter((item) => contains(item, drop.at, boxOf)).at(-1) : slots[0];
    if (slot && isCutout(layer)) {
      standIn(slot, layer, boxOf);
      rest.splice(rest.indexOf(slot), 1, layer);
      doc.layers = rest;
      return id;
    }
    if (slot) {
      fillSlot(slot, layer, boxOf);
      doc.layers = rest;
      return slot.id;
    }
  }

  if (!drop) {
    layer.x = doc.width / 2;
    layer.y = doc.height / 2;
    if (layer.type === "image" && size.w > doc.width * 0.8) {
      const factor = (doc.width * 0.8) / size.w;
      layer.width *= factor;
      if (layer.height) layer.height *= factor;
    }
  }
  doc.layers = [...rest, layer];
  return id;
}
