/** Finds where a picture goes in a design, and puts it there. */
import { uid } from "../../studio/palette.ts";
import type { DesignDoc, ImageLayer } from "../../studio/types.ts";
import { coversCanvas, imageLayer, purposeOf, type BoxOf, type Target } from "./context.ts";

/** What the person pressed. */
export type Source = { from: "toolbar" } | { from: "background" } | { from: "layer"; id: string };

/** The part of the studio store this file needs. */
export type Store = {
  doc: DesignDoc | null;
  endGesture: () => void;
  patchDoc: (fn: (doc: DesignDoc) => void, history?: boolean) => void;
  setBackgroundImage: (src: string | null) => void;
  select: (id: string | null) => void;
};

/** The drawing a template shows until it gets a real picture. */
const isEmptySlot = (layer: DesignDoc["layers"][number]): layer is ImageLayer =>
  layer.type === "image" && layer.name === "Picture" && /^data:image\/svg\+xml[;,]/i.test(layer.src);

export function targetOf(doc: DesignDoc, source: Source, boxOf: BoxOf): Target {
  if (source.from === "background") return { kind: "background" };
  if (source.from === "layer" && imageLayer(doc, source.id)) return { kind: "layer", id: source.id };
  if (purposeOf(doc) === "compare") {
    const empty = doc.layers.find(isEmptySlot);
    if (empty) return { kind: "layer", id: empty.id };
  }
  // A second full-canvas picture would end up hidden behind the first, so that one is replaced.
  const made = doc.layers.find((layer) => layer.type === "image" && layer.ai && !layer.hidden && coversCanvas(doc, layer, boxOf));
  return made ? { kind: "layer", id: made.id } : { kind: "canvas" };
}

/** Changes the design in one undo step. Returns false when the target is gone. */
export function insertPicture(store: Store, target: Target, src: string, ai: { skill: string; subject: string }): boolean {
  if (!store.doc || (target.kind === "layer" && !imageLayer(store.doc, target.id))) return false;
  // An open edit, such as a focused text field, would otherwise swallow this step.
  store.endGesture();
  if (target.kind === "background") {
    store.setBackgroundImage(src);
    return true;
  }
  if (target.kind === "layer") {
    store.patchDoc((doc) => {
      const layer = imageLayer(doc, target.id);
      if (!layer) return;
      layer.src = src;
      layer.ai = ai;
      delete layer.svgColors;
      delete layer.strokeWidth;
      delete layer.icon;
    }, true);
    store.select(target.id);
    return true;
  }
  const id = uid();
  store.patchDoc((doc) => {
    const layer: ImageLayer = {
      id,
      name: "AI image",
      type: "image",
      src,
      x: doc.width / 2,
      y: doc.height / 2,
      width: doc.width,
      radius: 0,
      rotation: 0,
      opacity: 1,
      locked: false,
      hidden: false,
      shadow: false,
      ai,
    };
    const slot = doc.layers.findIndex(isEmptySlot);
    doc.layers.splice(Math.max(0, slot), slot < 0 ? 0 : 1, layer);
  }, true);
  store.select(id);
  return true;
}
