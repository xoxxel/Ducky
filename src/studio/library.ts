/**
 * The Library: icons (bundled, fetched on demand), the user's saved components
 * (stored on this device and shared by every design) and ready-made blocks.
 */
import { create } from "zustand";
import { loadFonts } from "@/studio/fonts";
import { idbLibraryAll, idbLibraryDelete, idbLibraryPut } from "@/studio/idb";
import { isSvgSource, whenDecoded } from "@/studio/images";
import { uid } from "@/studio/palette";
import { measure, renderDocument, renderThumb } from "@/studio/render";
import { cloneLayer, findLayer, useStudio } from "@/studio/store";
import type { DesignDoc, ImageLayer, Layer, LibraryItem } from "@/studio/types";

/* ---------- Icons ---------- */

export type Icon = { name: string; inner: string; words: string };

let iconsPromise: Promise<Icon[]> | null = null;

export function loadIcons(): Promise<Icon[]> {
  if (!iconsPromise) {
    iconsPromise = fetch("/icons/synthline.json")
      .then((response) => {
        if (!response.ok) throw new Error("Icons unavailable");
        return response.json() as Promise<{ icons: [string, string][] }>;
      })
      .then((data) => data.icons.map(([name, inner]) => ({ name, inner, words: name.replace(/-/g, " ") })))
      .catch((error: unknown) => {
        iconsPromise = null;
        throw error;
      });
  }
  return iconsPromise;
}

/** Ranks icons for a query: name start > word start > anywhere. */
export function searchIcons(icons: Icon[], query: string): Icon[] {
  const q = query.trim().toLowerCase().replace(/\s+/g, " ");
  if (!q) return icons;
  const scored: { icon: Icon; score: number }[] = [];
  for (const icon of icons) {
    const index = icon.words.indexOf(q);
    if (index < 0) {
      // Every word of the query must appear somewhere.
      if (!q.split(" ").every((part) => icon.words.includes(part))) continue;
      scored.push({ icon, score: 3 });
      continue;
    }
    scored.push({ icon, score: index === 0 ? 0 : icon.words[index - 1] === " " ? 1 : 2 });
  }
  return scored.sort((a, b) => a.score - b.score || a.icon.name.length - b.icon.name.length).map((entry) => entry.icon);
}

/* ---------- Saved components ---------- */

const THUMB_PAD = 0.12;

/** Preview background that shows light and dark artwork alike. */
export const CHECKER = "checker";

function checkerThumb(doc: DesignDoc, size = 240): string {
  const canvas = document.createElement("canvas");
  const scale = size / Math.max(doc.width, doc.height);
  canvas.width = Math.max(1, Math.round(doc.width * scale));
  canvas.height = Math.max(1, Math.round(doc.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  const cell = 12;
  for (let y = 0; y < canvas.height; y += cell) {
    for (let x = 0; x < canvas.width; x += cell) {
      ctx.fillStyle = (x / cell + y / cell) % 2 === 0 ? "#d9dae0" : "#b9bbc4";
      ctx.fillRect(x, y, cell, cell);
    }
  }
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  renderDocument(ctx, { ...doc, background: { ...doc.background, color: "transparent", color2: "transparent" } });
  return canvas.toDataURL("image/jpeg", 0.8);
}

/**
 * Renders a single layer on a square thumbnail (JPEG data URL). `background` is a
 * color or CHECKER. `minEdge` keeps small pieces (a badge) small instead of filling it.
 */
export async function previewLayer(layer: Layer, background: string, minEdge = 0): Promise<string> {
  const shown: Layer = { ...cloneLayer(layer), rotation: 0, hidden: false, opacity: 1 };
  // Fonts and images must be ready before measuring, or the size is wrong.
  const images: string[] = [];
  const faces: { font: string; weight: number }[] = [];
  const visit = (item: Layer) => {
    if (item.type === "image") images.push(item.src);
    if (item.type === "text") faces.push({ font: item.font, weight: item.weight });
    if (item.type === "group") item.children.forEach(visit);
  };
  visit(shown);
  await Promise.all([loadFonts(faces), ...images.map((src) => whenDecoded(src))]);
  const size = measure(shown);
  const edge = Math.max(minEdge, Math.max(size.w, size.h) * (1 + THUMB_PAD * 2));
  const doc: DesignDoc = {
    version: 1,
    id: "thumb",
    title: "",
    width: Math.max(1, Math.round(Math.max(edge, size.w * 1.1))),
    height: Math.max(1, Math.round(Math.max(edge, size.h * 1.1))),
    formatId: "custom",
    background: { kind: "solid", color: background, color2: background, angle: 0, image: null, dim: 0 },
    layers: [],
    createdAt: 0,
    updatedAt: 0,
  };
  shown.x = doc.width / 2;
  shown.y = doc.height / 2;
  doc.layers = [shown];
  return background === CHECKER ? checkerThumb(doc) : renderThumb(doc, 240);
}

type LibraryState = {
  items: LibraryItem[];
  status: "idle" | "loading" | "ready" | "error";
  load: () => Promise<void>;
  /** Saves a layer of the open design as a reusable component. */
  saveLayer: (layerId: string, name: string) => Promise<boolean>;
  /** Saves an uploaded SVG (data URL) as a component. */
  saveSvg: (src: string, name: string) => Promise<boolean>;
  rename: (id: string, name: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
};

const cleanName = (name: string, fallback: string) => name.trim().slice(0, 48) || fallback;

export const useLibrary = create<LibraryState>((set, get) => {
  async function store(item: LibraryItem): Promise<boolean> {
    try {
      await idbLibraryPut(item);
      set({ items: [item, ...get().items.filter((entry) => entry.id !== item.id)] });
      return true;
    } catch {
      useStudio.getState().showToast("Couldn’t save to your library.");
      return false;
    }
  }

  return {
    items: [],
    status: "idle",

    load: async () => {
      if (get().status === "loading" || get().status === "ready") return;
      set({ status: "loading" });
      try {
        const rows = await idbLibraryAll();
        set({ items: rows.sort((a, b) => b.createdAt - a.createdAt), status: "ready" });
        // Uploaded SVGs saved before "original colors" existed were drawn as one flat color.
        for (const item of rows) {
          const layer = item.layer;
          if (layer.type !== "image" || layer.icon || layer.svgColors || !isSvgSource(layer.src)) continue;
          const fixed: LibraryItem = { ...item, layer: { ...layer, svgColors: "original" } };
          fixed.thumb = await previewLayer(fixed.layer, CHECKER);
          await store(fixed);
        }
        set({ items: [...get().items].sort((a, b) => b.createdAt - a.createdAt) });
      } catch {
        set({ status: "error" });
      }
    },

    saveLayer: async (layerId, name) => {
      const doc = useStudio.getState().doc;
      const found = findLayer(doc, layerId);
      if (!doc || !found) return false;
      const layer = { ...cloneLayer(found.layer), x: 0, y: 0, locked: false, hidden: false };
      layer.name = cleanName(name, found.layer.name);
      const ok = await store({
        id: uid(),
        name: layer.name,
        layer,
        unit: Math.min(doc.width, doc.height),
        thumb: await previewLayer(layer, doc.background.color, Math.min(doc.width, doc.height) * 0.45),
        createdAt: Date.now(),
      });
      if (ok) useStudio.getState().showToast(`Saved “${layer.name}” to your library`);
      return ok;
    },

    saveSvg: async (src, name) => {
      const unit = 1080;
      const layer: ImageLayer = {
        id: uid(),
        name: cleanName(name, "SVG"),
        x: 0,
        y: 0,
        rotation: 0,
        opacity: 1,
        locked: false,
        hidden: false,
        shadow: false,
        type: "image",
        src,
        width: Math.round(unit * 0.3),
        radius: 0,
        svgColors: "original",
      };
      return store({ id: uid(), name: layer.name, layer, unit, thumb: await previewLayer(layer, CHECKER), createdAt: Date.now() });
    },

    rename: async (id, name) => {
      const item = get().items.find((entry) => entry.id === id);
      if (!item) return;
      const next = { ...item, name: cleanName(name, item.name), layer: { ...item.layer, name: cleanName(name, item.name) } };
      await store(next);
    },

    remove: async (id) => {
      try {
        await idbLibraryDelete(id);
        set({ items: get().items.filter((entry) => entry.id !== id) });
      } catch {
        useStudio.getState().showToast("Couldn’t remove that component.");
      }
    },
  };
});

/** Reads an SVG file the user picked, rejecting anything that could run code. */
export async function readSvgFile(file: File): Promise<string> {
  if (file.size > 1_000_000) throw new Error("SVG files must be under 1 MB.");
  const source = await file.text();
  const doc = new DOMParser().parseFromString(source, "image/svg+xml");
  const root = doc.documentElement;
  if (root.nodeName.toLowerCase() !== "svg" || doc.querySelector("parsererror")) throw new Error("That isn’t a valid SVG file.");
  for (const node of [root, ...root.querySelectorAll("*")]) {
    if (["script", "foreignobject", "iframe"].includes(node.nodeName.toLowerCase())) node.remove();
    for (const attribute of [...node.attributes]) {
      if (/^on/i.test(attribute.name) || /^\s*javascript:/i.test(attribute.value)) node.removeAttribute(attribute.name);
    }
  }
  // Give the SVG a size so it keeps its aspect ratio when drawn.
  if (!root.getAttribute("width") || !root.getAttribute("height")) {
    const box = root.getAttribute("viewBox")?.split(/[\s,]+/).map(Number);
    if (box && box.length === 4 && box[2]! > 0 && box[3]! > 0) {
      const scale = 480 / Math.max(box[2]!, box[3]!);
      root.setAttribute("width", String(Math.round(box[2]! * scale)));
      root.setAttribute("height", String(Math.round(box[3]! * scale)));
    }
  }
  const svg = new XMLSerializer().serializeToString(root);
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
