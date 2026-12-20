import { Capacitor, registerPlugin } from "@capacitor/core";
import { checkDesign } from "@/studio/check";
import { ASSET_FOLDER, bytesToDataUrl, dataUrlToBytes, mimeOfPath, packDesigns, unpackDucky, withAssetPaths } from "@/studio/ducky-file";
import { slug } from "@/studio/names";
import { writeZip } from "@/studio/zip";
import type { Folder, ProjectRecord } from "@/studio/types";

/**
 * Files on the phone. On the Android app every design is mirrored as a `.ducky` file in
 * Documents/Ducky/Designs, its pictures in Documents/Ducky/Assets (each once, named by content), and
 * folders in Documents/Ducky/library.json, so designs survive the app's storage being cleared.
 * Backups and exports go to Documents/Ducky/Backups. In a browser these are
 * no-ops except backup, which downloads a file instead.
 *
 * Needs the native Filesystem plugin in the Android build:
 *   npm install @capacitor/filesystem && npx cap sync android
 * We talk to it through `registerPlugin`, so the web bundle doesn't depend on the package.
 */

type Directory = "DOCUMENTS";
type FileEntry = { name: string; type: "file" | "directory" };
type FilesystemPlugin = {
  /** Without `encoding`, `data` is base64 and the file is written as bytes. */
  writeFile(options: { path: string; data: string; directory: Directory; encoding?: "utf8"; recursive?: boolean }): Promise<{ uri: string }>;
  /** Without `encoding`, the bytes come back as base64. */
  readFile(options: { path: string; directory: Directory; encoding?: "utf8" }): Promise<{ data: string | Blob }>;
  readdir(options: { path: string; directory: Directory }): Promise<{ files: Array<FileEntry | string> }>;
  deleteFile(options: { path: string; directory: Directory }): Promise<void>;
  requestPermissions(): Promise<{ publicStorage: string }>;
};

const Filesystem = registerPlugin<FilesystemPlugin>("Filesystem");
const DIR: Directory = "DOCUMENTS";
const ROOT = "Ducky";
const DESIGNS = `${ROOT}/Designs`;
const BACKUPS = `${ROOT}/Backups`;
const EXPORTS = `${ROOT}/Exports`;
const ASSETS = `${ROOT}/Assets`;
const LIBRARY = `${ROOT}/library.json`;

export const DEVICE_FOLDER_LABEL = "Documents/Ducky";

export type DuckyFile = {
  app: "ducky";
  version: 1;
  exportedAt: number;
  folders: Folder[];
  projects: ProjectRecord[];
};

export function deviceFilesAvailable(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("Filesystem");
  } catch {
    return false;
  }
}

export function isNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

let permission: Promise<void> | null = null;
function ensurePermission(): Promise<void> {
  if (!permission) {
    // Only older Android versions need this for Documents; newer ones resolve immediately.
    permission = Filesystem.requestPermissions().then(
      () => undefined,
      () => undefined,
    );
  }
  return permission;
}

/** `<title>-<id prefix>.ducky` — readable in a file manager, still unique. */
function designFileName(record: { id: string; title: string }): string {
  return `${slug(record.title)}-${record.id.slice(0, 8)}.ducky`;
}

function idSuffix(id: string): string {
  return `-${id.slice(0, 8)}.ducky`;
}

/** File names we've seen per design id, so a renamed design replaces its old file. */
const knownFiles = new Map<string, string>();

function entryName(entry: FileEntry | string): string {
  return typeof entry === "string" ? entry : entry.name;
}

async function listDesignFiles(): Promise<string[]> {
  try {
    const { files } = await Filesystem.readdir({ path: DESIGNS, directory: DIR });
    return files.map(entryName).filter((name) => name.endsWith(".ducky"));
  } catch {
    return [];
  }
}

async function readText(path: string): Promise<string | null> {
  try {
    const { data } = await Filesystem.readFile({ path, directory: DIR, encoding: "utf8" });
    return typeof data === "string" ? data : await data.text();
  } catch {
    return null;
  }
}

function wrap(projects: ProjectRecord[], folders: Folder[]): DuckyFile {
  return { app: "ducky", version: 1, exportedAt: Date.now(), folders, projects };
}

export type ParsedFile = {
  projects: ProjectRecord[];
  folders: Folder[];
  /** Designs that couldn't be used at all. */
  refused: number;
  /** What was repaired or left out, for people (and models) writing these files. */
  problems: string[];
};

/** Accepts a backup, a single-design file, or a bare design JSON. Returns null if it isn't ours. */
export function parseDuckyFile(text: string): ParsedFile | null {
  try {
    return parseDucky(JSON.parse(text));
  } catch {
    return null;
  }
}

/** Like parseDuckyFile, for a file already parsed (and its pictures read, see unpackDucky). */
export function parseDucky(raw: unknown): ParsedFile | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Partial<DuckyFile> & Partial<ProjectRecord>;
  const projects = Array.isArray(value.projects) ? value.projects : value.layers && value.id ? [value as ProjectRecord] : [];
  const folders = Array.isArray(value.folders) ? value.folders : [];
  if (projects.length === 0 && folders.length === 0) return null;
  const valid: ProjectRecord[] = [];
  const problems: string[] = [];
  for (const item of projects as unknown[]) {
    const checked = checkDesign(item);
    problems.push(...checked.problems);
    if (!checked.doc) continue;
    const thumb = (item as Partial<ProjectRecord>).thumb;
    valid.push({ ...checked.doc, thumb: typeof thumb === "string" ? thumb : "" });
  }
  return {
    projects: valid,
    refused: projects.length - valid.length,
    problems,
    folders: folders.filter((item): item is Folder => !!item && typeof item.id === "string" && typeof item.name === "string"),
  };
}

/** Reads every design and the folder list mirrored on the phone. */
export async function readDeviceLibrary(): Promise<{ projects: ProjectRecord[]; folders: Folder[] }> {
  if (!deviceFilesAvailable()) return { projects: [], folders: [] };
  await ensurePermission();
  const projects: ProjectRecord[] = [];
  const readFile = (path: string) => (path.startsWith(ASSET_FOLDER) ? readAsset(path.slice(ASSET_FOLDER.length)) : Promise.resolve(null));
  for (const name of await listDesignFiles()) {
    const text = await readText(`${DESIGNS}/${name}`);
    const unpacked = text ? await unpackDucky(new TextEncoder().encode(text), { readFile }).catch(() => null) : null;
    const parsed = unpacked ? parseDucky(unpacked.raw) : null;
    for (const project of parsed?.projects ?? []) {
      knownFiles.set(project.id, name);
      projects.push(project);
    }
  }
  const library = await readText(LIBRARY);
  const folders = library ? parseDuckyFile(library)?.folders ?? [] : [];
  return { projects, folders };
}

async function readAsset(name: string): Promise<string | null> {
  const mime = mimeOfPath(name);
  if (!mime || name.includes("/")) return null;
  try {
    const { data } = await Filesystem.readFile({ path: `${ASSETS}/${name}`, directory: DIR });
    const base64 = typeof data === "string" ? data : bytesToDataUrl(new Uint8Array(await data.arrayBuffer()), mime).split(",")[1]!;
    return `data:${mime};base64,${base64}`;
  } catch {
    return null;
  }
}

/** Names of the pictures already in Documents/Ducky/Assets; read once. */
let assetFiles: Promise<Set<string>> | null = null;
function storedAssets(): Promise<Set<string>> {
  assetFiles ??= Filesystem.readdir({ path: ASSETS, directory: DIR }).then(
    ({ files }) => new Set(files.map(entryName)),
    () => new Set<string>(),
  );
  return assetFiles;
}

export async function writeDesignFile(record: ProjectRecord, folders: Folder[]): Promise<void> {
  if (!deviceFilesAvailable()) return;
  await ensurePermission();
  const name = designFileName(record);
  const previous = knownFiles.get(record.id);
  const { design, assets } = await withAssetPaths(record);
  const stored = await storedAssets();
  for (const [path, src] of assets) {
    const file = path.slice(ASSET_FOLDER.length);
    if (stored.has(file)) continue;
    const bytes = dataUrlToBytes(src);
    if (!bytes) continue;
    const base64 = bytesToDataUrl(bytes.bytes, bytes.mime).split(",")[1]!;
    await Filesystem.writeFile({ path: `${ASSETS}/${file}`, data: base64, directory: DIR, recursive: true });
    stored.add(file);
  }
  await Filesystem.writeFile({
    path: `${DESIGNS}/${name}`,
    data: JSON.stringify(wrap([design], folders.filter((folder) => folder.id === record.folderId))),
    directory: DIR,
    encoding: "utf8",
    recursive: true,
  });
  knownFiles.set(record.id, name);
  if (previous && previous !== name) {
    await Filesystem.deleteFile({ path: `${DESIGNS}/${previous}`, directory: DIR }).catch(() => {});
  }
}

export async function deleteDesignFile(id: string): Promise<void> {
  if (!deviceFilesAvailable()) return;
  const names = knownFiles.has(id)
    ? [knownFiles.get(id)!]
    : (await listDesignFiles()).filter((name) => name.endsWith(idSuffix(id)));
  knownFiles.delete(id);
  await Promise.all(names.map((name) => Filesystem.deleteFile({ path: `${DESIGNS}/${name}`, directory: DIR }).catch(() => {})));
}

export async function writeLibraryFile(folders: Folder[]): Promise<void> {
  if (!deviceFilesAvailable()) return;
  await ensurePermission();
  await Filesystem.writeFile({
    path: LIBRARY,
    data: JSON.stringify(wrap([], folders)),
    directory: DIR,
    encoding: "utf8",
    recursive: true,
  });
}

/**
 * Saves designs as one `.ducky` file: a full backup, a folder or a single design. On the phone
 * it goes to Documents/Ducky/Backups and the location is returned; in a browser it downloads.
 */
/**
 * Saves pictures of a folder's designs. On the Android app they go, one file each, to
 * Documents/Ducky/Exports/<folder>-<time>/. In a browser one picture downloads as it is and
 * several download together as a zip.
 */
export async function saveImages(files: { name: string; data: Uint8Array; mime: string }[], baseName: string): Promise<string> {
  const stamp = new Date().toISOString().slice(0, 16).replace("T", "_").replace(":", "-");
  const folder = `${slug(baseName)}-${stamp}`;
  if (deviceFilesAvailable()) {
    await ensurePermission();
    for (const file of files) {
      await Filesystem.writeFile({ path: `${EXPORTS}/${folder}/${file.name}`, data: bytesToDataUrl(file.data, file.mime).split(",")[1]!, directory: DIR, recursive: true });
    }
    return `${DEVICE_FOLDER_LABEL}/Exports/${folder}`;
  }
  const single = files.length === 1 ? files[0]! : null;
  const name = single ? single.name : `${folder}.zip`;
  const blob = single
    ? new Blob([single.data as BlobPart], { type: single.mime })
    : new Blob([writeZip(files) as BlobPart], { type: "application/zip" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return name;
}

export async function saveBackup(projects: ProjectRecord[], folders: Folder[], baseName: string): Promise<string> {
  const stamp = new Date().toISOString().slice(0, 16).replace("T", "_").replace(":", "-");
  const name = `${slug(baseName)}-${stamp}.ducky`;
  const { data, zipped } = await packDesigns(projects, folders);
  if (deviceFilesAvailable()) {
    await ensurePermission();
    await Filesystem.writeFile({ path: `${BACKUPS}/${name}`, data: bytesToDataUrl(data, "application/octet-stream").split(",")[1]!, directory: DIR, recursive: true });
    return `${DEVICE_FOLDER_LABEL}/Backups/${name}`;
  }
  const url = URL.createObjectURL(new Blob([data as BlobPart], { type: zipped ? "application/zip" : "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return name;
}
