import { create } from "zustand";
import { formatById } from "@/studio/formats";
import { FONT_FAMILIES, fontOptionFor } from "@/studio/fonts";
import { idbAll, idbDelete, idbPut } from "@/studio/idb";
import { isLight, uid } from "@/studio/palette";
import { measure } from "@/studio/render";
import { renderThumb } from "@/studio/render";
import { templateById } from "@/studio/templates";
import type { AlignEdge, DesignDoc, FontName, Layer, ProjectRecord, ShapeKind, TextLayer } from "@/studio/types";

export type Sheet = "none" | "layers" | "inspect";

type StudioState = {
  booted: boolean;
  booting: boolean;
  fontsReady: boolean;
  projects: ProjectRecord[];
  mode: "home" | "edit";
  doc: DesignDoc | null;
  selectedId: string | null;
  editing: boolean;
  sheet: Sheet;
  past: string[];
  future: string[];
  gesturing: boolean;
  toast: string | null;
  boot: () => Promise<void>;
  createBlank: (formatId: string) => Promise<void>;
  createFromTemplate: (templateId: string) => Promise<void>;
  openProject: (id: string) => void;
  closeEditor: () => void;
  duplicateProject: (id: string) => Promise<void>;
  deleteProject: (id: string) => Promise<void>;
  flush: () => Promise<void>;
  undo: () => void;
  redo: () => void;
  beginGesture: () => void;
  endGesture: () => void;
  patchDoc: (fn: (doc: DesignDoc) => void, history?: boolean) => void;
  select: (id: string | null) => void;
  setSheet: (sheet: Sheet) => void;
  startEditing: () => void;
  stopEditing: () => void;
  addText: () => void;
  addShape: (shape: ShapeKind) => void;
  addImage: (src: string) => void;
  replaceImage: (src: string) => void;
  setBackgroundImage: (src: string | null) => void;
  deleteSelected: () => void;
  duplicateSelected: () => void;
  reorder: (id: string, direction: -1 | 1) => void;
  toggleLock: (id: string) => void;
  toggleHide: (id: string) => void;
  renameLayer: (id: string, name: string, history?: boolean) => void;
  alignSelected: (edge: AlignEdge) => void;
  nudgeSelected: (dx: number, dy: number) => void;
  setFormat: (formatId: string) => void;
  showToast: (message: string) => void;
};

const HISTORY_LIMIT = 35;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let toastTimer: ReturnType<typeof setTimeout> | null = null;

function cloneDoc(doc: DesignDoc): DesignDoc {
  return {
    ...doc,
    background: { ...doc.background },
    layers: doc.layers.map((layer) => ({ ...layer })),
  };
}

function strip(record: ProjectRecord): DesignDoc {
  const { thumb: _thumb, ...doc } = record;
  return doc;
}

function nextName(doc: DesignDoc, base: string): string {
  const count = doc.layers.filter((layer) => layer.name === base || layer.name.startsWith(`${base} `)).length;
  return count === 0 ? base : `${base} ${count + 1}`;
}

function baseLayer(doc: DesignDoc, name: string) {
  return {
    id: uid(),
    name,
    x: doc.width / 2,
    y: doc.height / 2,
    rotation: 0,
    opacity: 1,
    locked: false,
    hidden: false,
    shadow: false,
  };
}

function ink(doc: DesignDoc): string {
  return isLight(doc.background.color) ? "#1c1b19" : "#f4f4f5";
}

function mergeProjects(fromDb: ProjectRecord[], memory: ProjectRecord[]): ProjectRecord[] {
  const map = new Map<string, ProjectRecord>();
  for (const project of fromDb) map.set(project.id, project);
  for (const project of memory) {
    const previous = map.get(project.id);
    if (!previous || project.updatedAt >= previous.updatedAt) map.set(project.id, project);
  }
  return [...map.values()].sort((a, b) => b.updatedAt - a.updatedAt);
}

async function loadFonts() {
  if (typeof document === "undefined" || !document.fonts) return;
  await Promise.all(
    FONT_FAMILIES.flatMap(({ name, weights }) =>
      weights.map((weight) => document.fonts.load(`${weight} 48px "${name}"`)),
    ),
  );
  await document.fonts.ready;
}

export const useStudio = create<StudioState>((set, get) => {
  function scheduleSave() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      void get().flush();
    }, 360);
  }

  async function persist(doc: DesignDoc) {
    try {
      await loadFonts();
    } catch {
      /* thumbs still render with fallback metrics */
    }
    let thumb = "";
    try {
      thumb = renderThumb(doc);
    } catch {
      thumb = "";
    }
    const record: ProjectRecord = { ...doc, thumb };
    try {
      await idbPut(record);
    } catch {
      get().showToast("Couldn’t save this design in the browser.");
    }
    set((state) => ({
      projects: mergeProjects(
        [],
        [...state.projects.filter((item) => item.id !== record.id), record],
      ),
    }));
  }

  function commit(fn: (doc: DesignDoc) => void, history: boolean) {
    const current = get();
    if (!current.doc) return;
    const before = current.doc;
    const doc = cloneDoc(before);
    fn(doc);
    doc.updatedAt = Date.now();
    const recordHistory = history && !current.gesturing;
    set({
      doc,
      past: recordHistory ? [...current.past, JSON.stringify(before)].slice(-HISTORY_LIMIT) : current.past,
      future: recordHistory ? [] : current.future,
    });
    if (!get().gesturing) scheduleSave();
  }

  return {
    booted: false,
    booting: false,
    fontsReady: false,
    projects: [],
    mode: "home",
    doc: null,
    selectedId: null,
    editing: false,
    sheet: "none",
    past: [],
    future: [],
    gesturing: false,
    toast: null,

    boot: async () => {
      if (get().booted || get().booting) return;
      set({ booting: true });
      void loadFonts().then(() => set({ fontsReady: true }));
      let rows: ProjectRecord[] = [];
      try {
        rows = await idbAll();
      } catch {
        rows = [];
      }
      set((state) => ({
        booting: false,
        booted: true,
        projects: mergeProjects(rows, state.projects),
      }));
    },

    createBlank: async (formatId) => {
      const format = formatById(formatId);
      const now = Date.now();
      const doc: DesignDoc = {
        version: 1,
        id: uid(),
        title: format.name,
        width: format.w,
        height: format.h,
        formatId: format.id,
        background: { kind: "solid", color: "#141518", color2: "#0c0d10", angle: 180, image: null, dim: 0.35 },
        layers: [],
        createdAt: now,
        updatedAt: now,
      };
      set({
        doc,
        mode: "edit",
        selectedId: null,
        editing: false,
        sheet: "none",
        past: [],
        future: [],
        gesturing: false,
      });
      await persist(doc);
    },

    createFromTemplate: async (templateId) => {
      const template = templateById(templateId);
      if (!template) return;
      const source = template.build();
      const now = Date.now();
      const doc: DesignDoc = {
        ...cloneDoc(source),
        id: uid(),
        title: template.name,
        createdAt: now,
        updatedAt: now,
        layers: source.layers.map((layer) => ({ ...layer, id: uid() })),
      };
      set({
        doc,
        mode: "edit",
        selectedId: null,
        editing: false,
        sheet: "none",
        past: [],
        future: [],
        gesturing: false,
      });
      await persist(doc);
    },

    openProject: (id) => {
      const record = get().projects.find((item) => item.id === id);
      if (!record) return;
      set({
        doc: cloneDoc(strip(record)),
        mode: "edit",
        selectedId: null,
        editing: false,
        sheet: "none",
        past: [],
        future: [],
        gesturing: false,
      });
    },

    closeEditor: () => {
      const doc = get().doc;
      if (doc) void persist(doc);
      if (saveTimer) {
        clearTimeout(saveTimer);
        saveTimer = null;
      }
      set({ mode: "home", doc: null, selectedId: null, editing: false, sheet: "none", past: [], future: [], gesturing: false });
    },

    duplicateProject: async (id) => {
      const record = get().projects.find((item) => item.id === id);
      if (!record) return;
      const now = Date.now();
      const source = strip(record);
      const doc: DesignDoc = {
        ...cloneDoc(source),
        id: uid(),
        title: `Copy of ${source.title}`.slice(0, 80),
        createdAt: now,
        updatedAt: now,
        layers: source.layers.map((layer) => ({ ...layer, id: uid() })),
      };
      await persist(doc);
      get().showToast("Duplicate saved");
    },

    deleteProject: async (id) => {
      try {
        await idbDelete(id);
      } catch {
        get().showToast("Couldn’t delete that design.");
        return;
      }
      set((state) => ({ projects: state.projects.filter((item) => item.id !== id) }));
    },

    flush: async () => {
      if (saveTimer) {
        clearTimeout(saveTimer);
        saveTimer = null;
      }
      if (get().gesturing) set({ gesturing: false });
      const doc = get().doc;
      if (doc) await persist(doc);
    },

    undo: () => {
      const state = get();
      if (!state.doc || state.past.length === 0) return;
      const previous = state.past[state.past.length - 1];
      if (!previous) return;
      const doc = JSON.parse(previous) as DesignDoc;
      const selectedId = doc.layers.some((layer) => layer.id === state.selectedId) ? state.selectedId : null;
      set({
        doc,
        past: state.past.slice(0, -1),
        future: [JSON.stringify(state.doc), ...state.future].slice(0, HISTORY_LIMIT),
        selectedId,
        editing: false,
        gesturing: false,
      });
      scheduleSave();
    },

    redo: () => {
      const state = get();
      if (!state.doc || state.future.length === 0) return;
      const next = state.future[0];
      if (!next) return;
      const doc = JSON.parse(next) as DesignDoc;
      const selectedId = doc.layers.some((layer) => layer.id === state.selectedId) ? state.selectedId : null;
      set({
        doc,
        future: state.future.slice(1),
        past: [...state.past, JSON.stringify(state.doc)].slice(-HISTORY_LIMIT),
        selectedId,
        editing: false,
        gesturing: false,
      });
      scheduleSave();
    },

    beginGesture: () => {
      const state = get();
      if (!state.doc || state.gesturing) return;
      set({
        gesturing: true,
        past: [...state.past, JSON.stringify(state.doc)].slice(-HISTORY_LIMIT),
        future: [],
      });
    },

    endGesture: () => {
      if (!get().gesturing) return;
      set({ gesturing: false });
      scheduleSave();
    },

    patchDoc: (fn, history = true) => commit(fn, history),

    select: (id) => set({ selectedId: id, editing: false }),

    setSheet: (sheet) => set({ sheet }),

    startEditing: () => {
      const desktop = typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches;
      const layer = get().doc?.layers.find((item) => item.id === get().selectedId);
      if (!layer || layer.type !== "text") return;
      set({ editing: desktop, sheet: desktop ? get().sheet : "inspect" });
    },

    stopEditing: () => set({ editing: false }),

    addText: () => {
      const doc = get().doc;
      if (!doc) return;
      const size = Math.round(Math.min(doc.width, doc.height) * 0.078);
      const layer: TextLayer = {
        ...baseLayer(doc, nextName(doc, "Text")),
        type: "text",
        text: "Add a headline",
        font: "Oddval",
        weight: 600,
        size,
        lineHeight: 1.05,
        letterSpacing: 0,
        align: "center",
        color: ink(doc),
        bg: null,
        padX: 0,
        padY: 0,
        radius: 12,
        strokeWidth: 0,
        stroke: "#111111",
        fixedWidth: false,
        maxWidth: Math.round(doc.width * 0.78),
      };
      commit((draft) => {
        draft.layers.push(layer);
      }, true);
      const desktop = typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches;
      set({ selectedId: layer.id, editing: desktop, sheet: desktop ? "none" : "inspect" });
    },

    addShape: (shape) => {
      const doc = get().doc;
      if (!doc) return;
      const light = isLight(doc.background.color);
      const fill = light ? "#1c1b19" : "#2c2e36";
      const width = shape === "line" ? Math.round(doc.width * 0.42) : Math.round(doc.width * (shape === "ellipse" ? 0.34 : 0.62));
      const height =
        shape === "line" ? Math.max(4, Math.round(doc.width * 0.006)) : Math.round(doc.height * (shape === "ellipse" ? 0.28 : 0.16));
      const name = shape === "ellipse" ? "Circle" : shape === "line" ? "Line" : "Rectangle";
      const layer: Layer = {
        ...baseLayer(doc, nextName(doc, name)),
        type: "shape",
        shape,
        width,
        height: shape === "ellipse" ? width : height,
        radius: 0,
        fill,
        strokeWidth: 0,
        stroke: light ? "#1c1b19" : "#f4f4f5",
      };
      commit((draft) => {
        draft.layers.push(layer);
      }, true);
      set({ selectedId: layer.id, editing: false, sheet: "none" });
    },

    addImage: (src) => {
      const doc = get().doc;
      if (!doc) return;
      const layer: Layer = {
        ...baseLayer(doc, nextName(doc, "Image")),
        type: "image",
        src,
        width: Math.round(doc.width * 0.62),
        radius: 0,
      };
      commit((draft) => {
        draft.layers.push(layer);
      }, true);
      set({ selectedId: layer.id, editing: false, sheet: "none" });
    },

    replaceImage: (src) => {
      const id = get().selectedId;
      if (!id) return;
      commit((draft) => {
        const layer = draft.layers.find((item) => item.id === id);
        if (layer && layer.type === "image") layer.src = src;
      }, true);
    },

    setBackgroundImage: (src) => {
      commit((draft) => {
        draft.background.image = src;
      }, true);
    },

    deleteSelected: () => {
      const id = get().selectedId;
      if (!id) return;
      commit((draft) => {
        draft.layers = draft.layers.filter((layer) => layer.id !== id);
      }, true);
      set({ selectedId: null, editing: false });
    },

    duplicateSelected: () => {
      const id = get().selectedId;
      const doc = get().doc;
      if (!id || !doc) return;
      const source = doc.layers.find((layer) => layer.id === id);
      if (!source) return;
      const copy: Layer = { ...source, id: uid(), name: nextName(doc, source.name), x: source.x + 28, y: source.y + 28 };
      commit((draft) => {
        draft.layers.push(copy);
      }, true);
      set({ selectedId: copy.id, editing: false });
    },

    reorder: (id, direction) => {
      commit((draft) => {
        const index = draft.layers.findIndex((layer) => layer.id === id);
        const next = index + direction;
        if (index < 0 || next < 0 || next >= draft.layers.length) return;
        const [layer] = draft.layers.splice(index, 1);
        if (layer) draft.layers.splice(next, 0, layer);
      }, true);
    },

    toggleLock: (id) => {
      commit((draft) => {
        const layer = draft.layers.find((item) => item.id === id);
        if (layer) layer.locked = !layer.locked;
      }, true);
    },

    toggleHide: (id) => {
      commit((draft) => {
        const layer = draft.layers.find((item) => item.id === id);
        if (layer) layer.hidden = !layer.hidden;
      }, true);
    },

    renameLayer: (id, name, history = false) => {
      commit((draft) => {
        const layer = draft.layers.find((item) => item.id === id);
        if (layer) layer.name = name.slice(0, 48);
      }, history);
    },

    alignSelected: (edge) => {
      const id = get().selectedId;
      if (!id) return;
      commit((draft) => {
        const layer = draft.layers.find((item) => item.id === id);
        if (!layer) return;
        const size = measure(layer);
        if (edge === "left") layer.x = size.w / 2;
        if (edge === "center") layer.x = draft.width / 2;
        if (edge === "right") layer.x = draft.width - size.w / 2;
        if (edge === "top") layer.y = size.h / 2;
        if (edge === "middle") layer.y = draft.height / 2;
        if (edge === "bottom") layer.y = draft.height - size.h / 2;
      }, true);
    },

    nudgeSelected: (dx, dy) => {
      const id = get().selectedId;
      if (!id) return;
      commit((draft) => {
        const layer = draft.layers.find((item) => item.id === id);
        if (!layer || layer.locked) return;
        layer.x += dx;
        layer.y += dy;
      }, false);
    },

    setFormat: (formatId) => {
      const format = formatById(formatId);
      commit((draft) => {
        if (draft.width === format.w && draft.height === format.h) {
          draft.formatId = format.id;
          return;
        }
        const sx = format.w / draft.width;
        const sy = format.h / draft.height;
        const uniform = Math.min(sx, sy);
        for (const layer of draft.layers) {
          layer.x *= sx;
          layer.y *= sy;
          if (layer.type === "text") {
            layer.size = Math.max(8, Math.round(layer.size * uniform));
            layer.maxWidth *= sx;
          } else if (layer.type === "shape") {
            layer.width *= sx;
            layer.height *= sy;
          } else {
            layer.width *= sx;
          }
        }
        draft.width = format.w;
        draft.height = format.h;
        draft.formatId = format.id;
      }, true);
    },

    showToast: (message) => {
      if (toastTimer) clearTimeout(toastTimer);
      set({ toast: message });
      toastTimer = setTimeout(() => set({ toast: null }), 2400);
    },
  };
});

export function selectedLayer(): Layer | null {
  const { doc, selectedId } = useStudio.getState();
  if (!doc || !selectedId) return null;
  return doc.layers.find((layer) => layer.id === selectedId) ?? null;
}

export function patchLayer(id: string, fn: (layer: Layer) => void, history = false) {
  useStudio.getState().patchDoc((doc) => {
    const layer = doc.layers.find((item) => item.id === id);
    if (layer) fn(layer);
  }, history);
}

export function setFontFamily(id: string, font: FontName) {
  useStudio.getState().beginGesture();
  patchLayer(id, (layer) => {
    if (layer.type !== "text") return;
    layer.font = font;
    const option = fontOptionFor(font);
    if (!option.weights.some((weight) => weight === layer.weight)) {
      layer.weight = option.defaultWeight;
    }
  }, false);
  useStudio.getState().endGesture();
}
