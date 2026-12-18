/**
 * The `.ducky` file: plain JSON, or a zip with `ducky.json` and the pictures in `assets/`.
 * A picture in a file can be a path inside the zip, an https link, SVG markup, or a data URL;
 * reading a file turns all of them into data URLs, which is what the editor draws.
 * The format is described for people and AI models in docs/ducky-format.md.
 *
 * Relative `.ts` imports let `node --test` and `npm run ducky:check` load this file.
 */
import { isPostFile, postPictures } from "./kardano/post-file.ts";
import { isZip, readZip, writeZip } from "./zip.ts";
import type { DesignDoc, Folder, ProjectRecord } from "./types.ts";

export const DESIGN_FILE = "ducky.json";
export const ASSET_FOLDER = "assets/";
/** Biggest picture a file or a link may bring in. */
export const MAX_PICTURE_BYTES = 10 * 1024 * 1024;

const MIME_BY_EXTENSION: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
  svg: "image/svg+xml",
};

export function mimeOfPath(path: string): string | undefined {
  return MIME_BY_EXTENSION[path.split(/[?#]/)[0]!.split(".").pop()?.toLowerCase() ?? ""];
}

function extensionOf(mime: string): string {
  if (mime === "image/jpeg") return "jpg";
  if (mime === "image/svg+xml") return "svg";
  return mime.replace(/^image\//, "").replace(/[^a-z\d]/g, "") || "png";
}

/** Recognizes a picture by its first bytes, for files without a known extension. */
export function sniffPicture(bytes: Uint8Array): string | undefined {
  const at = (index: number, ...values: number[]) => values.every((value, offset) => bytes[index + offset] === value);
  if (at(0, 0x89, 0x50, 0x4e, 0x47)) return "image/png";
  if (at(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (at(0, 0x47, 0x49, 0x46, 0x38)) return "image/gif";
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return "image/webp";
  if (at(4, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66)) return "image/avif";
  if (/^\s*(<\?xml[\s\S]*?)?<svg[\s>]/i.test(new TextDecoder().decode(bytes.subarray(0, 512)))) return "image/svg+xml";
  return undefined;
}

export function bytesToDataUrl(bytes: Uint8Array, mime: string): string {
  let binary = "";
  for (let at = 0; at < bytes.length; at += 0x8000) binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return `data:${mime};base64,${btoa(binary)}`;
}

export function dataUrlToBytes(src: string): { bytes: Uint8Array; mime: string } | null {
  const match = /^data:([^;,]+)((?:;[^;,]*)*),/i.exec(src);
  if (!match) return null;
  const payload = src.slice(match[0].length);
  try {
    if (/;base64/i.test(match[2] ?? "")) {
      const binary = atob(payload);
      return { bytes: Uint8Array.from(binary, (character) => character.charCodeAt(0)), mime: match[1]!.toLowerCase() };
    }
    return { bytes: new TextEncoder().encode(decodeURIComponent(payload)), mime: match[1]!.toLowerCase() };
  } catch {
    return null;
  }
}

export function isSvgMarkup(value: string): boolean {
  return /^\s*(<\?xml[\s\S]*?\?>\s*)?(<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(value);
}

export function svgMarkupToDataUrl(markup: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup.trim())}`;
}

const isDataPicture = (value: string) => /^data:image\//i.test(value);

/* ---------- Where a design keeps its pictures ---------- */

type Raw = Record<string, unknown>;
const isObject = (value: unknown): value is Raw => !!value && typeof value === "object" && !Array.isArray(value);

type Slot = {
  value: unknown;
  set: (value: string) => void;
  /** Makes the design drawable without the picture. */
  fail: () => void;
  layer?: Raw;
};

function slotsOfDesign(design: Raw, slots: Slot[]) {
  const background = design.background;
  if (isObject(background) && background.image != null) {
    slots.push({
      value: background.image,
      set: (value) => (background.image = value),
      fail: () => (background.image = null),
    });
  }
  const visit = (layer: unknown) => {
    if (!isObject(layer)) return;
    if (Array.isArray(layer.children)) layer.children.forEach(visit);
    if (layer.type !== "image") return;
    slots.push({ value: layer.src, set: (value) => (layer.src = value), fail: () => toPlaceholder(layer), layer });
  };
  if (Array.isArray(design.layers)) design.layers.forEach(visit);
}

/** The designs in a parsed file: a backup lists them in `projects`, a single design is the file itself. */
function designsOf(raw: unknown): Raw[] {
  if (!isObject(raw)) return [];
  if (Array.isArray(raw.projects)) return raw.projects.filter(isObject);
  return Array.isArray(raw.layers) ? [raw] : [];
}

/** A grey frame of the same size, so the layout survives a picture that couldn't be read. */
function toPlaceholder(layer: Raw) {
  const width = typeof layer.width === "number" && layer.width > 0 ? layer.width : 300;
  const height = typeof layer.height === "number" && layer.height > 0 ? layer.height : width;
  for (const key of ["src", "tint", "svgColors", "strokeWidth", "icon", "ai"]) delete layer[key];
  Object.assign(layer, {
    type: "shape",
    shape: "rect",
    name: "Missing picture",
    width,
    height,
    radius: typeof layer.radius === "number" ? layer.radius : 0,
    fill: "#d9dce3",
    strokeWidth: 0,
    stroke: "#111111",
  });
}

/* ---------- Assets: each picture stored once, under a name made from its content ---------- */

const pathCache = new Map<string, Promise<string>>();

async function digest(text: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (subtle) {
    const hash = new Uint8Array(await subtle.digest("SHA-256", new TextEncoder().encode(text)));
    return [...hash.subarray(0, 10)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  }
  // Pages served over plain http (e.g. a phone on the local network) have no crypto.subtle.
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    a = Math.imul(a ^ code, 0x01000193) >>> 0;
    b = Math.imul(b ^ code, 0x5bd1e995) >>> 0;
  }
  return `${a.toString(16).padStart(8, "0")}${b.toString(16).padStart(8, "0")}${text.length.toString(16)}`;
}

/** `assets/<hash>.<ext>` for a data URL; the same picture always gets the same name. */
export function assetPath(src: string): Promise<string> {
  let path = pathCache.get(src);
  if (!path) {
    const mime = /^data:([^;,]+)/i.exec(src)?.[1]?.toLowerCase() ?? "image/png";
    path = digest(src).then((hash) => `${ASSET_FOLDER}${hash}.${extensionOf(mime)}`);
    if (pathCache.size > 500) pathCache.clear();
    pathCache.set(src, path);
  }
  return path;
}

export const isAssetPath = (value: unknown): value is string => typeof value === "string" && value.startsWith(ASSET_FOLDER);

/** A copy of the design whose embedded pictures are replaced by asset paths, and those pictures. */
export async function withAssetPaths<T extends object>(design: T): Promise<{ design: T; assets: Map<string, string> }> {
  const copy = structuredClone(design) as T;
  const slots: Slot[] = [];
  slotsOfDesign(copy as Raw, slots);
  const assets = new Map<string, string>();
  for (const slot of slots) {
    if (typeof slot.value !== "string" || !isDataPicture(slot.value)) continue;
    const path = await assetPath(slot.value);
    assets.set(path, slot.value);
    slot.set(path);
  }
  return { design: copy, assets };
}

/** The asset paths a stored design points to. */
export function assetPathsOf(design: object): string[] {
  const slots: Slot[] = [];
  slotsOfDesign(design as Raw, slots);
  return [...new Set(slots.map((slot) => slot.value).filter(isAssetPath))];
}

/** Puts the pictures back into a stored design. Paths without a stored picture are left as they are. */
export function withPictures<T extends object>(design: T, pictures: Map<string, string>): T {
  if (assetPathsOf(design).length === 0) return design;
  const copy = structuredClone(design) as T;
  const slots: Slot[] = [];
  slotsOfDesign(copy as Raw, slots);
  for (const slot of slots) {
    const picture = isAssetPath(slot.value) ? pictures.get(slot.value) : undefined;
    if (picture) slot.set(picture);
  }
  return copy;
}

/* ---------- Writing ---------- */

/**
 * The file for these designs. With pictures it's a zip, so each picture is a real file and is
 * stored once; without, it's readable JSON. Thumbnails are left out and made again on import.
 */
export async function packDesigns(projects: ProjectRecord[], folders: Folder[]): Promise<{ data: Uint8Array; zipped: boolean }> {
  const pictures = new Map<string, Uint8Array>();
  const designs: object[] = [];
  for (const project of projects) {
    const { thumb: _thumb, ...rest } = project;
    const { design, assets } = await withAssetPaths(rest);
    designs.push(design);
    for (const [path, src] of assets) {
      const bytes = pictures.has(path) ? null : dataUrlToBytes(src);
      if (bytes) pictures.set(path, bytes.bytes);
    }
  }
  const json = new TextEncoder().encode(
    JSON.stringify({ app: "ducky", version: 1, exportedAt: Date.now(), folders, projects: designs }, null, 2),
  );
  if (pictures.size === 0) return { data: json, zipped: false };
  return {
    data: writeZip([{ name: DESIGN_FILE, data: json }, ...[...pictures].map(([name, data]) => ({ name, data }))]),
    zipped: true,
  };
}

/* ---------- Reading ---------- */

export type PictureReaders = {
  /** Downloads a link and returns a data URL. Without it, links count as missing. */
  fetchImage?: (url: string) => Promise<string>;
  /** Reads a path that isn't in the zip (e.g. the phone's Assets folder). */
  readFile?: (path: string) => Promise<string | null>;
  /** Shrinks or re-encodes a picture that came from a file or a link. */
  prepare?: (src: string) => Promise<string>;
};

export type Unpacked = {
  /** The parsed file with every picture as a data URL (or a placeholder). */
  raw: unknown;
  /** Pictures that couldn't be read, as they were written in the file. */
  missing: string[];
  /** Pictures that were downloaded from links. */
  downloaded: number;
};

function pathVariants(path: string): string[] {
  const clean = path.replace(/\\/g, "/").replace(/^(\.\/|\/)+/, "");
  let decoded = clean;
  try {
    decoded = decodeURIComponent(clean);
  } catch {
    /* keep it as written */
  }
  return [...new Set([path, clean, decoded])];
}

function fromZip(files: Map<string, Uint8Array>, path: string): string | null {
  const wanted = pathVariants(path);
  let bytes: Uint8Array | undefined;
  let name = "";
  for (const candidate of wanted) {
    if (files.has(candidate)) {
      name = candidate;
      bytes = files.get(candidate);
      break;
    }
  }
  if (!bytes) {
    const lower = new Set(wanted.map((candidate) => candidate.toLowerCase()));
    for (const [key, value] of files) {
      if (lower.has(key.toLowerCase())) {
        name = key;
        bytes = value;
        break;
      }
    }
  }
  if (!bytes || bytes.length > MAX_PICTURE_BYTES) return null;
  const mime = sniffPicture(bytes) ?? mimeOfPath(name);
  return mime ? bytesToDataUrl(bytes, mime) : null;
}

/** The design JSON inside a zip: ducky.json, or the only JSON file at the top. */
function designEntry(files: Map<string, Uint8Array>): Uint8Array | undefined {
  if (files.has(DESIGN_FILE)) return files.get(DESIGN_FILE);
  const top = [...files.keys()].filter((name) => !name.includes("/") && /\.(json|ducky)$/i.test(name));
  return top.length >= 1 ? files.get(top[0]!) : undefined;
}

async function eachLimited<T>(items: T[], limit: number, run: (item: T) => Promise<void>) {
  let next = 0;
  const worker = async () => {
    while (next < items.length) await run(items[next++]!);
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

/** UTF-8, or UTF-16 when the file starts with its byte order mark (Notepad's "Unicode"). */
function decodeText(bytes: Uint8Array): string {
  const label = bytes[0] === 0xff && bytes[1] === 0xfe ? "utf-16le" : bytes[0] === 0xfe && bytes[1] === 0xff ? "utf-16be" : "utf-8";
  return new TextDecoder(label).decode(bytes).replace(/^\uFEFF/, "");
}

/**
 * JSON, also when it was copied from a chat with something around it: a ```json fence, or a
 * sentence before or after. Returns undefined when there is no JSON object in the text.
 */
export function parseLoose(text: string): unknown {
  const tries = [text.trim()];
  const fence = /```[a-z]*\s*\n([\s\S]*?)\n\s*```/i.exec(text);
  if (fence) tries.push(fence[1]!.trim());
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start >= 0 && end > start) tries.push(text.slice(start, end + 1));
  for (const attempt of tries) {
    try {
      return JSON.parse(attempt);
    } catch {
      // Try the next way of reading it.
    }
  }
  return undefined;
}

/** Reads a `.ducky` file of either kind. Returns null when it isn't JSON at all. */
export async function unpackDucky(input: Uint8Array, readers: PictureReaders = {}): Promise<Unpacked | null> {
  let files: Map<string, Uint8Array> | undefined;
  let text: string;
  if (isZip(input)) {
    files = await readZip(input);
    const entry = designEntry(files);
    if (!entry) throw new Error(`The zip has no ${DESIGN_FILE}.`);
    text = decodeText(entry);
  } else {
    text = decodeText(input);
  }
  const raw = parseLoose(text);
  if (raw === undefined) return null;

  const slots: Slot[] = [];
  if (isPostFile(raw)) {
    for (const picture of postPictures(raw)) slots.push({ value: picture.value, set: picture.set, fail: picture.drop });
  } else {
    for (const design of designsOf(raw)) slotsOfDesign(design, slots);
  }

  const results = new Map<string, Promise<string | null>>();
  let downloaded = 0;
  const read = (value: string): Promise<string | null> => {
    if (isDataPicture(value)) return Promise.resolve(value);
    if (isSvgMarkup(value)) return Promise.resolve(svgMarkupToDataUrl(value));
    const prepare = async (src: string | null) => (src && readers.prepare ? readers.prepare(src) : src);
    if (/^https?:\/\//i.test(value.trim())) {
      if (!readers.fetchImage) return Promise.resolve(null);
      return readers.fetchImage(value.trim()).then(async (src) => {
        downloaded += 1;
        return prepare(src);
      });
    }
    if (/^[a-z][a-z\d+.-]*:/i.test(value)) return Promise.resolve(null);
    const local = files ? fromZip(files, value) : null;
    if (local) return prepare(local);
    return readers.readFile ? readers.readFile(value).then(prepare) : Promise.resolve(null);
  };

  const missing: string[] = [];
  await eachLimited(slots, 4, async (slot) => {
    if (typeof slot.value !== "string" || !slot.value.trim()) {
      missing.push(String(slot.value ?? "(empty)"));
      slot.fail();
      return;
    }
    let result = results.get(slot.value);
    if (!result) {
      result = read(slot.value).catch(() => null);
      results.set(slot.value, result);
    }
    const src = await result;
    if (!src) {
      missing.push(slot.value.length > 120 ? `${slot.value.slice(0, 117)}…` : slot.value);
      slot.fail();
      return;
    }
    const embedded = isDataPicture(slot.value);
    slot.set(src);
    // An SVG brought in as markup, a file or a link keeps its colors unless the file asks to
    // recolor it. Embedded ones keep the older meaning, so old backups look the same.
    if (!embedded && slot.layer && /^data:image\/svg\+xml/i.test(src) && slot.layer.svgColors === undefined && slot.layer.tint === undefined) {
      slot.layer.svgColors = "original";
    }
  });
  return { raw, missing, downloaded };
}

/**
 * Whether two copies of a design look the same, ignoring when they were saved, their thumbnail and
 * layer ids (a post laid out again gets new ones).
 */
export function sameDesign(a: DesignDoc, b: DesignDoc): boolean {
  const content = ({ thumb: _thumb, createdAt: _created, updatedAt: _updated, folderId: _folder, id: _id, ...rest }: DesignDoc & { thumb?: string }) =>
    JSON.stringify(rest, (name, value: unknown) => (name === "id" ? undefined : value));
  return content(a) === content(b);
}
