/** Decides what a picture is made for, and puts it beside the design. */
import { isEmptySlot, type Bounds, type BoxOf } from "../../studio/board.ts";
import { uid } from "../../studio/palette.ts";
import type { DesignDoc, ImageLayer } from "../../studio/types.ts";
import { imageLayer, purposeOf, type Target } from "./context.ts";

/** The part of the studio store this file needs. */
export type Store = {
  endGesture: () => void;
  patchDoc: (fn: (doc: DesignDoc) => void, history?: boolean) => void;
};

const isPhoto = (layer: ImageLayer) => /^data:image\/(?!svg)/i.test(layer.src);

/** The shape of the selected photo or empty frame; otherwise that of the whole design. */
export function targetOf(doc: DesignDoc, selectedId: string | null, boxOf: BoxOf): Target {
  const framed = purposeOf(doc) === "compare";
  const selected = selectedId ? imageLayer(doc, selectedId) : null;
  // A cut-out has the shape of its subject, which says nothing about the next picture.
  if (selected && !selected.ai?.cutout && (isPhoto(selected) || (framed && isEmptySlot(selected)))) {
    const { w, h } = boxOf(selected);
    // A picture made for the whole design, wherever it lies now: the next one is for that too.
    const whole = Math.abs(w - doc.width) < doc.width * 0.02 && Math.abs(h - doc.height) < doc.height * 0.02;
    return whole ? { kind: "canvas" } : { kind: "layer", id: selected.id };
  }
  const empty = framed ? doc.layers.find(isEmptySlot) : undefined;
  return empty ? { kind: "layer", id: empty.id } : { kind: "canvas" };
}

/** Adds the picture at its place beside the design, in one undo step. Returns its id. */
export function insertPicture(store: Store, place: Bounds, src: string, ai: NonNullable<ImageLayer["ai"]>): string {
  // An open edit, such as a focused text field, would otherwise swallow this step.
  store.endGesture();
  const layer: ImageLayer = {
    id: uid(),
    name: ai.subject.replace(/{{?\s*\w+\s*}?}/g, "").replace(/\s+/g, " ").trim().slice(0, 32) || "Image",
    type: "image",
    src,
    x: place.x + place.w / 2,
    y: place.y + place.h / 2,
    width: place.w,
    radius: 0,
    rotation: 0,
    opacity: 1,
    locked: false,
    hidden: false,
    shadow: false,
    loose: true,
    ai,
  };
  store.patchDoc((doc) => {
    doc.layers.push(layer);
  }, true);
  return layer.id;
}
