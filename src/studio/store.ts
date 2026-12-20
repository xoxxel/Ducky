import { create } from "zustand";
import { isEmptySlot, placeInside } from "@/studio/board";
import { formatById } from "@/studio/formats";
import { iconDataUrl, isSvgSource, loadImages, readImageFile } from "@/studio/images";
import { clampWeight, loadFonts, onFontLoaded } from "@/studio/fonts";
import {
  deleteDesignFile,
  parseDucky,
  readDeviceLibrary,
  saveBackup,
  saveImages,
  writeDesignFile,
  writeLibraryFile,
} from "@/studio/device-files";
import { dataUrlToBytes, sameDesign, unpackDucky } from "@/studio/ducky-file";
import { exportImage, IMAGE_MIME, type ImageFormat } from "@/studio/export";
import { fetchImage } from "@/studio/fetch-image";
import { imageFileNames, inSlideOrder } from "@/studio/names";
import { checkPost, isPostFile } from "@/studio/kardano/post-file";
import { idbAll, idbDelete, idbPut, idbVersionAdd, idbVersions, type Version, type VersionSource } from "@/studio/idb";
import { isLight, uid } from "@/studio/palette";
import { fontFaces, groupLayout, measure, renderThumb } from "@/studio/render";
import { templateById } from "@/studio/templates";
import type {
  AlignEdge,
  ChildLayer,
  DesignDoc,
  Folder,
  FontName,
  GroupAlign,
  GroupLayer,
  ImageLayer,
  Layer,
  ProjectRecord,
  ShapeKind,
  ShapeLayer,
  TextLayer,
} from "@/studio/types";

export type Sheet = "none" | "layers" | "inspect";
export type HomeTab = "projects" | "recent";
export type FolderExportFormat = "ducky" | ImageFormat;

type StudioState = {
  booted: boolean;
  booting: boolean;
  /** Bumps whenever a font file finishes loading, so canvases redraw. */
  fontsEpoch: number;
  projects: ProjectRecord[];
  folders: Folder[];
  /** Folder shown in the library; null = all designs. New designs go here. */
  folderId: string | null;
  /** What the home screen lists: folders and loose designs, or the designs edited last. */
  homeTab: HomeTab;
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
  setFolder: (id: string | null) => void;
  showRecent: () => void;
  createFolder: (name: string) => string;
  renameFolder: (id: string, name: string) => void;
  /** null goes back to the first designs side by side. */
  setFolderCover: (id: string, coverId: string | null) => void;
  deleteFolder: (id: string) => void;
  moveProject: (id: string, folderId: string | null) => Promise<void>;
  renameProject: (id: string, title: string) => Promise<void>;
  /** Saves every design and folder in one file. */
  backup: () => Promise<void>;
  exportProject: (id: string) => Promise<void>;
  /** A folder as one Ducky file (still editable) or as pictures, one per design in slide order. */
  exportFolder: (id: string, format?: FolderExportFormat) => Promise<void>;
  /** Reads a `.ducky` file: JSON or a zip with assets/, with pictures as paths, links, SVG or data URLs. */
  importFile: (file: Blob) => Promise<void>;
  /** A design's earlier copies, newest first. */
  listVersions: (id: string) => Promise<Version[]>;
  /** Puts an earlier copy back; the current one is kept as a version first, so this can be undone too. */
  restoreVersion: (version: Version) => Promise<void>;
  /** Keeps the stored copy of each design as a version, e.g. before the assistant changes it. */
  keepVersions: (ids: string[], source: VersionSource) => Promise<void>;
  /** Saves a design made or changed outside the editor; one without a thumbnail gets one drawn. */
  putDesign: (doc: DesignDoc | ProjectRecord) => Promise<void>;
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
  addGroup: () => void;
  /** Adds a line icon from the icon library. */
  addIcon: (name: string, inner: string) => void;
  /** Adds a copy of a saved/preset layer, rescaled from a design whose min side was `unit`. */
  insertLayer: (layer: Layer, unit: number) => void;
  wrapInGroup: (id: string, name?: string) => void;
  moveToGroup: (layerId: string, groupId: string) => void;
  ungroup: (id: string) => void;
  addToGroup: (groupId: string, kind: "text" | ShapeKind) => void;
  addImageToGroup: (groupId: string, src: string) => void;
  moveIntoGroup: (layerId: string, groupId: string) => void;
  moveOutOfGroup: (childId: string) => void;
  setGroupAlign: (groupId: string, align: GroupAlign) => void;
  /** Moves a layer from beside the design into it. */
  placeLayer: (id: string) => void;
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

export function cloneLayer<T extends Layer>(layer: T): T {
  if (layer.type === "group") return { ...layer, children: layer.children.map((child) => ({ ...child })) };
  return { ...layer };
}

/** Deep copy with fresh ids for the layer and anything inside it. */
function reId<T extends Layer>(layer: T): T {
  const copy = cloneLayer(layer);
  copy.id = uid();
  if (copy.type === "group") copy.children = copy.children.map((child) => ({ ...child, id: uid() }));
  return copy;
}

function cloneDoc(doc: DesignDoc): DesignDoc {
  return {
    ...doc,
    background: { ...doc.background },
    layers: doc.layers.map((layer) => cloneLayer(layer)),
  };
}

export type Found = { layer: Layer; parent: GroupLayer | null; index: number };

/** Finds a layer anywhere in the document, including items inside blocks. */
export function findLayer(doc: DesignDoc | null | undefined, id: string | null | undefined): Found | null {
  if (!doc || !id) return null;
  for (let index = 0; index < doc.layers.length; index += 1) {
    const layer = doc.layers[index]!;
    if (layer.id === id) return { layer, parent: null, index };
    if (layer.type === "group") {
      const childIndex = layer.children.findIndex((child) => child.id === id);
      if (childIndex >= 0) return { layer: layer.children[childIndex]!, parent: layer, index: childIndex };
    }
  }
  return null;
}

function allLayers(doc: DesignDoc): Layer[] {
  return doc.layers.flatMap((layer) => (layer.type === "group" ? [layer, ...layer.children] : [layer]));
}

/** Where an item inside a block currently sits on the canvas. */
export function childWorld(group: GroupLayer, childId: string): { x: number; y: number; rotation: number } | null {
  const item = groupLayout(group).items.find((entry) => entry.layer.id === childId);
  if (!item) return null;
  const c = Math.cos(group.rotation);
  const s = Math.sin(group.rotation);
  return {
    x: group.x + item.x * c - item.y * s,
    y: group.y + item.x * s + item.y * c,
    rotation: group.rotation + item.layer.rotation,
  };
}

function scaleChild(layer: ChildLayer, factor: number) {
  if (layer.type === "text") {
    layer.size = Math.max(8, Math.round(layer.size * factor));
    layer.maxWidth *= factor;
    layer.padX *= factor;
    layer.padY *= factor;
    layer.radius *= factor;
  } else if (layer.type === "shape") {
    layer.width *= factor;
    layer.height *= factor;
    layer.radius *= factor;
    layer.strokeWidth *= factor;
  } else {
    layer.width *= factor;
    if (layer.height) layer.height *= factor;
    layer.radius *= factor;
  }
}

/** Resizes a whole layer (and a block's contents) by `factor`. */
export function scaleLayer(layer: Layer, factor: number) {
  if (layer.type === "group") {
    layer.gap *= factor;
    layer.padding *= factor;
    layer.radius *= factor;
    if (layer.strokeWidth) layer.strokeWidth *= factor;
    for (const child of layer.children) scaleChild(child, factor);
    return;
  }
  scaleChild(layer, factor);
}

function strip(record: ProjectRecord): DesignDoc {
  const { thumb: _thumb, ...doc } = record;
  return doc;
}

function nextName(doc: DesignDoc, base: string): string {
  const count = allLayers(doc).filter((layer) => layer.name === base || layer.name.startsWith(`${base} `)).length;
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

function makeText(doc: DesignDoc, scale = 0.078): TextLayer {
  return {
    ...baseLayer(doc, nextName(doc, "Text")),
    type: "text",
    text: "Add a headline",
    font: "Oddval",
    weight: 600,
    size: Math.round(Math.min(doc.width, doc.height) * scale),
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
}

function makeShape(doc: DesignDoc, shape: ShapeKind, scale = 1): ShapeLayer {
  const light = isLight(doc.background.color);
  const fill = light ? "#1c1b19" : "#2c2e36";
  const width = Math.round(doc.width * scale * (shape === "line" ? 0.42 : shape === "ellipse" ? 0.34 : 0.62));
  const height =
    shape === "line" ? Math.max(4, Math.round(doc.width * 0.006)) : Math.round(doc.height * scale * (shape === "ellipse" ? 0.28 : 0.16));
  const name = shape === "ellipse" ? "Circle" : shape === "line" ? "Line" : "Rectangle";
  return {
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
}

function makeImage(doc: DesignDoc, src: string, scale = 0.62): ImageLayer {
  return {
    ...baseLayer(doc, nextName(doc, "Image")),
    type: "image",
    src,
    width: Math.round(doc.width * scale),
    radius: 0,
    // Uploaded SVGs keep their own colors; "One color" in the inspector can repaint them.
    ...(isSvgSource(src) ? { svgColors: "original" as const } : {}),
  };
}

/** An item inside a block is positioned by the block, so its own x/y stay at zero. */
function asChild<T extends ChildLayer>(layer: T): T {
  return { ...layer, x: 0, y: 0, loose: undefined };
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

/** Pictures from files and links larger than uploads are scaled down; others, SVG and GIF stay as they are. */
export async function shrinkPicture(src: string): Promise<string> {
  if (/^data:image\/(svg|gif)/i.test(src)) return src;
  const image = new Image();
  image.src = src;
  const fits = await image.decode().then(
    () => Math.max(image.naturalWidth, image.naturalHeight) <= 1800,
    () => true,
  );
  const parsed = fits ? null : dataUrlToBytes(src);
  if (!parsed) return src;
  return readImageFile(new File([parsed.bytes as BlobPart], "picture", { type: parsed.mime })).catch(() => src);
}

const FOLDERS_KEY = "ducky.folders";

function loadFolders(): Folder[] {
  try {
    const raw = typeof localStorage === "undefined" ? null : localStorage.getItem(FOLDERS_KEY);
    const parsed = raw ? (JSON.parse(raw) as Folder[]) : [];
    return Array.isArray(parsed) ? parsed.filter((item) => item && typeof item.id === "string") : [];
  } catch {
    return [];
  }
}

function mergeFolders(a: Folder[], b: Folder[]): Folder[] {
  const map = new Map<string, Folder>();
  for (const folder of [...a, ...b]) if (!map.has(folder.id)) map.set(folder.id, folder);
  return [...map.values()].sort((x, y) => x.createdAt - y.createdAt);
}

export const useStudio = create<StudioState>((set, get) => {
  function scheduleSave() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      void get().flush();
    }, 360);
  }

  /** Latest save started per design, so a slow older save can't overwrite a newer one. */
  const saves = new Map<string, number>();

  /** Keeps the stored copy of a design as a version before it is replaced. */
  async function keepVersion(id: string, source: VersionSource) {
    const current = get().projects.find((item) => item.id === id);
    if (current) await idbVersionAdd(current, source).catch(() => {});
  }

  /** The design opened in the editor, until its first change is saved; that change keeps the opened copy as a version. */
  let editStart: string | null = null;

  async function persist(doc: DesignDoc) {
    const turn = (saves.get(doc.id) ?? 0) + 1;
    saves.set(doc.id, turn);
    try {
      await Promise.all([loadFonts(fontFaces(doc)), loadImages(doc)]);
    } catch {
      /* thumbs still render with fallback metrics */
    }
    if (saves.get(doc.id) !== turn) return;
    let thumb = "";
    try {
      thumb = renderThumb(doc);
    } catch {
      thumb = "";
    }
    const record: ProjectRecord = { ...doc, thumb };
    if (editStart === doc.id) {
      const before = get().projects.find((item) => item.id === doc.id);
      if (before && !sameDesign(before, doc)) {
        editStart = null;
        await keepVersion(doc.id, "edit");
      }
    }
    await saveRecord(record);
  }

  /** Writes a project to browser storage and its mirror file on the phone, then updates the list. */
  async function saveRecord(record: ProjectRecord) {
    try {
      await idbPut(record);
    } catch {
      get().showToast("Couldn’t save this design on the device.");
    }
    void writeDesignFile(record, get().folders).catch(() => {
      /* the browser copy still holds it */
    });
    set((state) => ({
      projects: mergeProjects(
        [],
        [...state.projects.filter((item) => item.id !== record.id), record],
      ),
    }));
  }

  function saveFolders(folders: Folder[]) {
    set({ folders });
    try {
      localStorage.setItem(FOLDERS_KEY, JSON.stringify(folders));
    } catch {
      /* private mode */
    }
    void writeLibraryFile(folders).catch(() => {});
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

  async function saveDuckyFile(projects: ProjectRecord[], folders: Folder[], name: string) {
    try {
      const where = await saveBackup(projects, folders, name);
      get().showToast(`Saved ${where}`);
    } catch {
      get().showToast("Couldn’t save the Ducky file.");
    }
  }

  return {
    booted: false,
    booting: false,
    fontsEpoch: 0,
    projects: [],
    folders: [],
    folderId: null,
    homeTab: "projects",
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
      onFontLoaded(() => set((state) => ({ fontsEpoch: state.fontsEpoch + 1 })));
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
        folders: mergeFolders(loadFolders(), state.folders),
      }));
      // Bring back anything that only exists as a file on the phone (e.g. after storage was cleared),
      // and make sure every design has a file copy.
      try {
        const device = await readDeviceLibrary();
        const folders = mergeFolders(get().folders, device.folders);
        if (folders.length !== get().folders.length) saveFolders(folders);
        const known = new Map(get().projects.map((item) => [item.id, item]));
        const restored = device.projects.filter((item) => {
          const current = known.get(item.id);
          return !current || item.updatedAt > current.updatedAt;
        });
        for (const record of restored) await idbPut(record).catch(() => {});
        const onDevice = new Map(device.projects.map((item) => [item.id, item.updatedAt]));
        for (const record of get().projects) {
          const fileTime = onDevice.get(record.id);
          if (fileTime === undefined || fileTime < record.updatedAt) void writeDesignFile(record, folders).catch(() => {});
        }
        if (restored.length) {
          set((state) => ({ projects: mergeProjects(restored, state.projects) }));
          get().showToast(`Restored ${restored.length} design${restored.length === 1 ? "" : "s"} from your phone`);
        }
      } catch {
        /* files are a backup layer; the browser copy still works */
      }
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
        folderId: get().folderId,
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
        folderId: get().folderId,
        createdAt: now,
        updatedAt: now,
        layers: source.layers.map((layer) => reId(layer)),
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
      editStart = id;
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
        layers: source.layers.map((layer) => reId(layer)),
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
      void deleteDesignFile(id).catch(() => {});
      set((state) => ({ projects: state.projects.filter((item) => item.id !== id) }));
    },

    setFolder: (id) => set({ folderId: id, homeTab: "projects" }),

    // Leaves the open folder too, so a design made from Recent doesn't land in it unnoticed.
    showRecent: () => set({ folderId: null, homeTab: "recent" }),

    createFolder: (name) => {
      const folder: Folder = { id: uid(), name: name.trim().slice(0, 40) || "New folder", createdAt: Date.now() };
      saveFolders([...get().folders, folder]);
      set({ folderId: folder.id, homeTab: "projects" });
      return folder.id;
    },

    renameFolder: (id, name) => {
      const clean = name.trim().slice(0, 40);
      if (!clean) return;
      saveFolders(get().folders.map((folder) => (folder.id === id ? { ...folder, name: clean } : folder)));
    },

    setFolderCover: (id, coverId) => {
      const folder = get().folders.find((item) => item.id === id);
      if (!folder || (folder.coverId ?? null) === coverId) return;
      saveFolders(get().folders.map((item) => (item.id === id ? { ...item, coverId } : item)));
    },

    deleteFolder: (id) => {
      // Designs aren't deleted with their folder; they go back to the top level of Projects.
      saveFolders(get().folders.filter((folder) => folder.id !== id));
      if (get().folderId === id) set({ folderId: null });
      for (const project of get().projects.filter((item) => item.folderId === id)) {
        void saveRecord({ ...project, folderId: null });
      }
    },

    moveProject: async (id, folderId) => {
      const project = get().projects.find((item) => item.id === id);
      if (!project || (project.folderId ?? null) === folderId) return;
      await saveRecord({ ...project, folderId, updatedAt: Date.now() });
      const name = folderId ? get().folders.find((folder) => folder.id === folderId)?.name : "Projects";
      if (name) get().showToast(`Moved to “${name}”`);
    },

    renameProject: async (id, title) => {
      const project = get().projects.find((item) => item.id === id);
      const clean = title.trim().slice(0, 80);
      if (!project || !clean || clean === project.title) return;
      await saveRecord({ ...project, title: clean, updatedAt: Date.now() });
    },

    backup: async () => {
      const { projects, folders } = get();
      if (projects.length === 0) {
        get().showToast("Nothing to back up yet.");
        return;
      }
      await saveDuckyFile(projects, folders, "ducky-backup");
    },

    exportProject: async (id) => {
      const project = get().projects.find((item) => item.id === id);
      if (!project) return;
      await saveDuckyFile([project], get().folders.filter((folder) => folder.id === project.folderId), project.title);
    },

    exportFolder: async (id, format = "ducky") => {
      const folder = get().folders.find((item) => item.id === id);
      if (!folder) return;
      const projects = inSlideOrder(get().projects.filter((item) => item.folderId === id));
      if (projects.length === 0) {
        get().showToast("This folder is empty.");
        return;
      }
      if (format === "ducky") {
        await saveDuckyFile(projects, [folder], folder.name);
        return;
      }
      const label = format.toUpperCase();
      get().showToast(`Exporting ${projects.length} ${label} ${projects.length === 1 ? "image" : "images"}…`);
      try {
        const names = imageFileNames(projects.map((item) => item.title), format);
        const files: { name: string; data: Uint8Array; mime: string }[] = [];
        for (const [index, project] of projects.entries()) {
          const blob = await exportImage(project, 1, format);
          files.push({ name: names[index]!, data: new Uint8Array(await blob.arrayBuffer()), mime: IMAGE_MIME[format] });
        }
        const where = await saveImages(files, folder.name);
        get().showToast(`Saved ${where}`);
      } catch {
        get().showToast(`Couldn’t export the ${label} images.`);
      }
    },

    importFile: async (file) => {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (bytes.length > 50_000) get().showToast("Reading the file…");
      let unpacked: Awaited<ReturnType<typeof unpackDucky>>;
      try {
        unpacked = await unpackDucky(bytes, { fetchImage, prepare: shrinkPicture });
      } catch (error) {
        get().showToast(error instanceof Error ? error.message : "That isn’t a Ducky file.");
        return;
      }
      // A post file holds only content: lay its slides out with the templates, into one folder.
      let laidOut: string[] | null = null;
      if (unpacked && isPostFile(unpacked.raw)) {
        try {
          const name = file instanceof File ? file.name.replace(/\.[^.]+$/, "") : undefined;
          const { post, problems } = checkPost(unpacked.raw, name);
          if (post.slides.length > 1) get().showToast(`Laying out ${post.slides.length} slides…`);
          const { makePost } = await import("@/studio/kardano/make");
          const made = await makePost(post);
          laidOut = [...problems, ...made.problems];
          unpacked.raw = { app: "ducky", version: 1, folders: made.folders, projects: made.projects };
        } catch (error) {
          get().showToast(error instanceof Error ? error.message : "That post file couldn’t be read.");
          return;
        }
      }
      const parsed = unpacked ? parseDucky(unpacked.raw) : null;
      if (!unpacked || !parsed) {
        get().showToast("That isn’t a Ducky file.");
        return;
      }
      const folders = mergeFolders(get().folders, parsed.folders);
      if (folders.length !== get().folders.length) saveFolders(folders);
      const known = new Map(get().projects.map((item) => [item.id, item]));
      let added = 0;
      let updated = 0;
      for (const record of parsed.projects) {
        // The same id is the same design: it is updated, never copied. The copy it replaces is
        // kept in its version history, so importing an older or wrong file can be undone.
        const current = known.get(record.id);
        if (current && sameDesign(current, record)) continue;
        const folderId = record.folderId && folders.some((folder) => folder.id === record.folderId) ? record.folderId : null;
        if (current) {
          await keepVersion(record.id, "import");
          if (get().doc?.id === record.id) get().closeEditor();
          updated += 1;
        } else {
          added += 1;
        }
        const next = { ...record, folderId, updatedAt: Math.max(record.updatedAt, (current?.updatedAt ?? 0) + 1) };
        // Files made outside the app (and exports) have no thumbnail; persist draws one.
        if (record.thumb) await saveRecord(next);
        else await persist(strip(next));
      }
      const plural = (count: number, word = "design") => `${count} ${word}${count === 1 ? "" : "s"}`;
      if (parsed.problems.length) console.warn("Ducky import:", parsed.problems);
      if (laidOut?.length) console.warn("Ducky import: slides that need a look", laidOut);
      if (unpacked.missing.length) console.warn("Ducky import: pictures not found", unpacked.missing);
      const lost = laidOut === null ? "left an empty frame" : "so those slides have no picture";
      const missing = unpacked.missing.length ? ` ${plural(unpacked.missing.length, "picture")} couldn’t be loaded, ${lost}.` : "";
      const done = [added ? `Imported ${plural(added)}` : "", updated ? `${added ? "updated" : "Updated"} ${plural(updated)} (the previous copies are in Version history)` : ""]
        .filter(Boolean)
        .join(", ");
      if (parsed.refused) {
        get().showToast(`${done ? `${done}. ` : ""}Couldn’t read ${plural(parsed.refused)}.${missing}`);
      } else if (done) {
        const fixed = parsed.problems.length ? ", but some parts weren’t valid and were fixed or left out" : "";
        const look = laidOut?.length ? ` ${plural(new Set(laidOut.map((problem) => problem.split(":")[0])).size, "slide")} may need a look.` : "";
        get().showToast(`${done}${fixed}.${missing}${look}`);
      } else {
        get().showToast("Those designs are already here, unchanged.");
      }
    },

    listVersions: (id) => idbVersions(id).catch(() => []),

    restoreVersion: async (version) => {
      const current = get().projects.find((item) => item.id === version.projectId);
      if (!current) return;
      if (get().doc?.id === current.id) await get().flush();
      await keepVersion(current.id, "restore");
      if (editStart === current.id) editStart = null;
      // The design stays where it is now; only its content goes back.
      const { thumb: _thumb, ...content } = version.record;
      await persist({ ...content, id: current.id, folderId: current.folderId, createdAt: current.createdAt, updatedAt: Date.now() });
      const restored = get().projects.find((item) => item.id === current.id);
      if (restored && get().doc?.id === current.id) set({ doc: cloneDoc(strip(restored)), past: [], future: [], selectedId: null });
      get().showToast("Earlier version restored. The one before it is in Version history.");
    },

    keepVersions: async (ids, source) => {
      for (const id of ids) await keepVersion(id, source);
    },

    putDesign: async (doc) => {
      // A design open in the editor is saved, replaced and opened again, so the editor stays.
      const open = get().doc?.id === doc.id && get().mode === "edit";
      if (open) get().closeEditor();
      if ("thumb" in doc && doc.thumb) await saveRecord(doc);
      else await persist(strip(doc as ProjectRecord));
      if (open) get().openProject(doc.id);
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
      const selectedId = findLayer(doc, state.selectedId) ? state.selectedId : null;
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
      const selectedId = findLayer(doc, state.selectedId) ? state.selectedId : null;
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
      if (!layer || layer.type !== "text") {
        const found = findLayer(get().doc, get().selectedId);
        if (found?.parent && found.layer.type === "text") set({ editing: false, sheet: "inspect" });
        return;
      }
      set({ editing: desktop, sheet: desktop ? get().sheet : "inspect" });
    },

    stopEditing: () => set({ editing: false }),

    addText: () => {
      const doc = get().doc;
      if (!doc) return;
      const layer = makeText(doc);
      commit((draft) => {
        draft.layers.push(layer);
      }, true);
      const desktop = typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches;
      set({ selectedId: layer.id, editing: desktop, sheet: desktop ? "none" : "inspect" });
    },

    addShape: (shape) => {
      const doc = get().doc;
      if (!doc) return;
      const layer = makeShape(doc, shape);
      commit((draft) => {
        draft.layers.push(layer);
      }, true);
      set({ selectedId: layer.id, editing: false, sheet: "none" });
    },

    addImage: (src) => {
      const doc = get().doc;
      if (!doc) return;
      const layer = makeImage(doc, src);
      commit((draft) => {
        draft.layers.push(layer);
      }, true);
      set({ selectedId: layer.id, editing: false, sheet: "none" });
    },

    addGroup: () => {
      const doc = get().doc;
      if (!doc) return;
      const unit = Math.min(doc.width, doc.height);
      const group: GroupLayer = {
        ...baseLayer(doc, nextName(doc, "Block")),
        type: "group",
        direction: "column",
        align: "center",
        gap: Math.round(unit * 0.022),
        padding: Math.round(unit * 0.04),
        fill: null,
        radius: Math.round(unit * 0.03),
        children: [],
      };
      const title = asChild({ ...makeText(doc, 0.064), name: "Title", text: "Block title" });
      group.children.push(title);
      const note = asChild({
        ...makeText(doc, 0.034),
        name: "Subtitle",
        text: "Add items and align them together",
        font: "Satoshi" as const,
        weight: 400,
        lineHeight: 1.3,
      });
      group.children.push(note);
      commit((draft) => {
        draft.layers.push(group);
      }, true);
      set({ selectedId: group.id, editing: false, sheet: "inspect" });
    },

    addIcon: (name, inner) => {
      const doc = get().doc;
      if (!doc) return;
      const label = name.replace(/-/g, " ").replace(/\b\w/, (c) => c.toUpperCase());
      const layer: ImageLayer = {
        ...makeImage(doc, iconDataUrl(inner), 0.18),
        name: nextName(doc, label),
        tint: ink(doc),
        svgColors: "single",
        strokeWidth: 2,
        icon: name,
      };
      commit((draft) => {
        draft.layers.push(layer);
      }, true);
      set({ selectedId: layer.id, editing: false, sheet: "none" });
    },

    insertLayer: (source, unit) => {
      const doc = get().doc;
      if (!doc) return;
      const layer = reId(source);
      const factor = Math.min(doc.width, doc.height) / Math.max(1, unit);
      if (Math.abs(factor - 1) > 0.001) scaleLayer(layer, factor);
      layer.x = doc.width / 2;
      layer.y = doc.height / 2;
      layer.locked = false;
      layer.hidden = false;
      delete layer.loose;
      layer.name = nextName(doc, layer.name);
      commit((draft) => {
        draft.layers.push(layer);
      }, true);
      set({ selectedId: layer.id, editing: false, sheet: "none" });
    },

    wrapInGroup: (id, name) => {
      const doc = get().doc;
      const found = findLayer(doc, id);
      if (!doc || !found || found.parent || found.layer.type === "group") return;
      const source = found.layer;
      const unit = Math.min(doc.width, doc.height);
      const group: GroupLayer = {
        ...baseLayer(doc, name?.trim() ? name.trim().slice(0, 48) : nextName(doc, "Block")),
        x: source.x,
        y: source.y,
        loose: source.loose,
        type: "group",
        direction: "column",
        align: "center",
        gap: Math.round(unit * 0.022),
        padding: 0,
        fill: null,
        radius: Math.round(unit * 0.03),
        children: [asChild(source as ChildLayer)],
      };
      commit((draft) => {
        const index = draft.layers.findIndex((layer) => layer.id === id);
        if (index >= 0) draft.layers.splice(index, 1, group);
      }, true);
      set({ selectedId: group.id, editing: false });
      get().showToast(`“${group.name}” created`);
    },

    ungroup: (id) => {
      const doc = get().doc;
      const found = findLayer(doc, id);
      if (!doc || !found || found.layer.type !== "group") return;
      const group = found.layer;
      const placed: Layer[] = group.children.map((child) => {
        const world = childWorld(group, child.id);
        return { ...child, x: world?.x ?? group.x, y: world?.y ?? group.y, rotation: world?.rotation ?? child.rotation, loose: group.loose };
      });
      commit((draft) => {
        const index = draft.layers.findIndex((layer) => layer.id === id);
        if (index >= 0) draft.layers.splice(index, 1, ...placed);
      }, true);
      set({ selectedId: placed[0]?.id ?? null, editing: false });
    },

    addToGroup: (groupId, kind) => {
      const doc = get().doc;
      if (!doc) return;
      const child = kind === "text" ? makeText(doc, 0.05) : makeShape(doc, kind, 0.5);
      commit((draft) => {
        const group = draft.layers.find((layer) => layer.id === groupId);
        if (group?.type === "group") group.children.push(asChild(child));
      }, true);
      set({ selectedId: child.id, editing: false });
    },

    addImageToGroup: (groupId, src) => {
      const doc = get().doc;
      if (!doc) return;
      const child = makeImage(doc, src, 0.4);
      commit((draft) => {
        const group = draft.layers.find((layer) => layer.id === groupId);
        if (group?.type === "group") group.children.push(asChild(child));
      }, true);
      set({ selectedId: child.id, editing: false });
    },

    moveIntoGroup: (layerId, groupId) => {
      commit((draft) => {
        const index = draft.layers.findIndex((layer) => layer.id === layerId);
        const group = draft.layers.find((layer) => layer.id === groupId);
        const layer = draft.layers[index];
        if (index < 0 || !layer || layer.type === "group" || group?.type !== "group") return;
        draft.layers.splice(index, 1);
        group.children.push(asChild(layer));
      }, true);
    },

    moveToGroup: (layerId, groupId) => {
      const found = findLayer(get().doc, layerId);
      if (!found || found.layer.type === "group" || found.parent?.id === groupId) return;
      commit((draft) => {
        const target = draft.layers.find((layer) => layer.id === groupId);
        if (target?.type !== "group") return;
        let moved: ChildLayer | null = null;
        const index = draft.layers.findIndex((layer) => layer.id === layerId);
        if (index >= 0) {
          moved = draft.layers[index] as ChildLayer;
          draft.layers.splice(index, 1);
        } else {
          for (const layer of draft.layers) {
            if (layer.type !== "group") continue;
            const child = layer.children.find((item) => item.id === layerId);
            if (child) {
              moved = child;
              layer.children = layer.children.filter((item) => item.id !== layerId);
            }
          }
        }
        if (moved) target.children.push(asChild(moved));
      }, true);
      const name = get().doc?.layers.find((layer) => layer.id === groupId)?.name;
      set({ selectedId: layerId, editing: false });
      if (name) get().showToast(`Added to “${name}”`);
    },

    moveOutOfGroup: (childId) => {
      const doc = get().doc;
      const found = findLayer(doc, childId);
      if (!doc || !found?.parent) return;
      const parent = found.parent;
      const world = childWorld(parent, childId);
      const unit = Math.min(doc.width, doc.height) * 0.03;
      commit((draft) => {
        const group = draft.layers.find((layer) => layer.id === parent.id);
        if (group?.type !== "group") return;
        const child = group.children.find((item) => item.id === childId);
        if (!child) return;
        group.children = group.children.filter((item) => item.id !== childId);
        const index = draft.layers.indexOf(group);
        draft.layers.splice(index + 1, 0, {
          ...child,
          x: Math.round(world?.x ?? group.x) + (world ? 0 : unit),
          y: Math.round(world?.y ?? group.y) + (world ? 0 : unit),
          rotation: world?.rotation ?? child.rotation,
          loose: parent.loose,
        });
      }, true);
      set({ selectedId: childId, editing: false });
    },

    setGroupAlign: (groupId, align) => {
      const textAlign = align === "start" ? "left" : align === "end" ? "right" : "center";
      commit((draft) => {
        const group = draft.layers.find((layer) => layer.id === groupId);
        if (group?.type !== "group") return;
        group.align = align;
        if (group.direction === "column") {
          for (const child of group.children) if (child.type === "text") child.align = textAlign;
        }
      }, true);
    },

    placeLayer: (id) => {
      let placed = id;
      commit((draft) => {
        placed = placeInside(draft, id, measure);
      }, true);
      set({ selectedId: placed, editing: false });
    },

    replaceImage: (src) => {
      const id = get().selectedId;
      if (!id) return;
      commit((draft) => {
        const layer = findLayer(draft, id)?.layer;
        if (layer && layer.type === "image") {
          // A template's empty slot is a frame: the new picture is cut to it.
          if (isEmptySlot(layer)) layer.height = measure(layer).h;
          layer.src = src;
          // A new picture starts with its own colors, and line-icon settings no longer apply.
          layer.svgColors = isSvgSource(src) ? "original" : undefined;
          delete layer.strokeWidth;
          delete layer.icon;
        }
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
      const parent = findLayer(get().doc, id)?.parent ?? null;
      commit((draft) => {
        draft.layers = draft.layers.filter((layer) => layer.id !== id);
        for (const layer of draft.layers) {
          if (layer.type === "group") layer.children = layer.children.filter((child) => child.id !== id);
        }
      }, true);
      set({ selectedId: parent ? parent.id : null, editing: false });
    },

    duplicateSelected: () => {
      const id = get().selectedId;
      const doc = get().doc;
      if (!id || !doc) return;
      const found = findLayer(doc, id);
      if (!found) return;
      const source = found.layer;
      if (found.parent) {
        const parentId = found.parent.id;
        const copy: ChildLayer = { ...(source as ChildLayer), id: uid(), name: nextName(doc, source.name) };
        commit((draft) => {
          const group = draft.layers.find((layer) => layer.id === parentId);
          if (group?.type !== "group") return;
          const index = group.children.findIndex((child) => child.id === id);
          group.children.splice(index + 1, 0, copy);
        }, true);
        set({ selectedId: copy.id, editing: false });
        return;
      }
      const copy: Layer = { ...reId(source), name: nextName(doc, source.name), x: source.x + 28, y: source.y + 28 };
      commit((draft) => {
        draft.layers.push(copy);
      }, true);
      set({ selectedId: copy.id, editing: false });
    },

    reorder: (id, direction) => {
      commit((draft) => {
        const found = findLayer(draft, id);
        if (!found) return;
        const list: Layer[] = found.parent ? found.parent.children : draft.layers;
        const index = found.index;
        const next = index + direction;
        if (next < 0 || next >= list.length) return;
        const [layer] = list.splice(index, 1);
        if (layer) list.splice(next, 0, layer);
      }, true);
    },

    toggleLock: (id) => {
      commit((draft) => {
        const layer = findLayer(draft, id)?.layer;
        if (layer) layer.locked = !layer.locked;
      }, true);
    },

    toggleHide: (id) => {
      commit((draft) => {
        const layer = findLayer(draft, id)?.layer;
        if (layer) layer.hidden = !layer.hidden;
      }, true);
    },

    renameLayer: (id, name, history = false) => {
      commit((draft) => {
        const layer = findLayer(draft, id)?.layer;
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
        delete layer.loose;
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
          if (layer.loose) {
            layer.x += format.w - draft.width;
            continue;
          }
          layer.x *= sx;
          layer.y *= sy;
          if (layer.type === "text") {
            layer.size = Math.max(8, Math.round(layer.size * uniform));
            layer.maxWidth *= sx;
          } else if (layer.type === "shape") {
            layer.width *= sx;
            layer.height *= sy;
          } else if (layer.type === "group") {
            layer.gap *= uniform;
            layer.padding *= uniform;
            layer.radius *= uniform;
            for (const child of layer.children) scaleChild(child, uniform);
          } else {
            layer.width *= sx;
            if (layer.height) layer.height *= sx;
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
      toastTimer = setTimeout(() => set({ toast: null }), message.length > 40 ? 4500 : 2400);
    },
  };
});

export function selectedLayer(): Layer | null {
  const { doc, selectedId } = useStudio.getState();
  return findLayer(doc, selectedId)?.layer ?? null;
}

export function patchLayer(id: string, fn: (layer: Layer) => void, history = false) {
  useStudio.getState().patchDoc((doc) => {
    const layer = findLayer(doc, id)?.layer;
    if (layer) fn(layer);
  }, history);
}

export function setFontFamily(id: string, font: FontName) {
  useStudio.getState().beginGesture();
  patchLayer(id, (layer) => {
    if (layer.type !== "text") return;
    layer.font = font;
    layer.weight = clampWeight(font, layer.weight);
  }, false);
  useStudio.getState().endGesture();
}
