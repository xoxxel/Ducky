import { assetPathsOf, withAssetPaths, withPictures } from "@/studio/ducky-file";
import type { LibraryItem, ProjectRecord } from "@/studio/types";

const DB_NAME = "northline";
const STORE = "projects";
/** Reusable components, shared by every design on this device. */
const LIBRARY = "library";
/** Every picture used by a design, stored once under `assets/<hash>.<ext>`. Designs keep only the path. */
const ASSETS = "assets";

export type Asset = { id: string; src: string; createdAt: number };

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 3);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "id" });
      if (!db.objectStoreNames.contains(LIBRARY)) db.createObjectStore(LIBRARY, { keyPath: "id" });
      if (!db.objectStoreNames.contains(ASSETS)) db.createObjectStore(ASSETS, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open storage"));
  });
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Storage failed"));
  });
}

/** Every design, with its pictures put back. Designs saved before assets existed are moved over. */
export async function idbAll(): Promise<ProjectRecord[]> {
  const db = await openDb();
  let rows: ProjectRecord[];
  let assets: Asset[];
  try {
    const tx = db.transaction([STORE, ASSETS], "readonly");
    [rows, assets] = await Promise.all([
      requestResult(tx.objectStore(STORE).getAll()) as Promise<ProjectRecord[]>,
      requestResult(tx.objectStore(ASSETS).getAll()) as Promise<Asset[]>,
    ]);
  } finally {
    db.close();
  }
  for (const asset of assets ?? []) knownAssets.add(asset.id);
  const pictures = new Map((assets ?? []).map((asset) => [asset.id, asset.src]));
  const embedded = (rows ?? []).filter((row) => JSON.stringify(row.layers).includes('"data:image/') || row.background?.image?.startsWith("data:"));
  if (embedded.length) void Promise.all(embedded.map((row) => idbPut(row).catch(() => {})));
  return (rows ?? []).map((row) => withPictures(row, pictures));
}

/** Asset ids already stored, so a design saved while it's edited doesn't rewrite its pictures. */
const knownAssets = new Set<string>();

export async function idbPut(record: ProjectRecord): Promise<void> {
  const { design, assets } = await withAssetPaths(record);
  const fresh = [...assets].filter(([id]) => !knownAssets.has(id));
  const db = await openDb();
  try {
    const tx = db.transaction([STORE, ASSETS], "readwrite");
    const done = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Could not save"));
      tx.onabort = () => reject(tx.error ?? new Error("Save aborted"));
    });
    const now = Date.now();
    for (const [id, src] of fresh) tx.objectStore(ASSETS).put({ id, src, createdAt: now } satisfies Asset);
    tx.objectStore(STORE).put(design);
    await done;
  } finally {
    db.close();
  }
  for (const [id] of fresh) knownAssets.add(id);
}

/** The pictures in the Assets store, newest first. */
export async function idbAssetsAll(): Promise<Asset[]> {
  const db = await openDb();
  try {
    const rows = (await requestResult(db.transaction(ASSETS, "readonly").objectStore(ASSETS).getAll())) as Asset[];
    return (rows ?? []).sort((a, b) => b.createdAt - a.createdAt);
  } finally {
    db.close();
  }
}

/** Removes a picture, unless a stored design still uses it. Returns whether it was removed. */
export async function idbAssetDelete(id: string): Promise<boolean> {
  const db = await openDb();
  try {
    const tx = db.transaction([STORE, ASSETS], "readwrite");
    const done = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Could not delete"));
      tx.onabort = () => reject(tx.error ?? new Error("Delete aborted"));
    });
    const rows = (await requestResult(tx.objectStore(STORE).getAll())) as ProjectRecord[];
    const used = rows.some((row) => assetPathsOf(row).includes(id));
    if (!used) tx.objectStore(ASSETS).delete(id);
    await done;
    if (!used) knownAssets.delete(id);
    return !used;
  } finally {
    db.close();
  }
}

export async function idbDelete(id: string): Promise<void> {
  const db = await openDb();
  try {
    const tx = db.transaction(STORE, "readwrite");
    const done = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Could not delete"));
      tx.onabort = () => reject(tx.error ?? new Error("Delete aborted"));
    });
    tx.objectStore(STORE).delete(id);
    await done;
  } finally {
    db.close();
  }
}

async function write(store: string, apply: (objects: IDBObjectStore) => void): Promise<void> {
  const db = await openDb();
  try {
    const tx = db.transaction(store, "readwrite");
    const done = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Could not save"));
      tx.onabort = () => reject(tx.error ?? new Error("Save aborted"));
    });
    apply(tx.objectStore(store));
    await done;
  } finally {
    db.close();
  }
}

export async function idbLibraryAll(): Promise<LibraryItem[]> {
  const db = await openDb();
  try {
    const rows = await requestResult(db.transaction(LIBRARY, "readonly").objectStore(LIBRARY).getAll());
    return (rows ?? []) as LibraryItem[];
  } finally {
    db.close();
  }
}

export function idbLibraryPut(item: LibraryItem): Promise<void> {
  return write(LIBRARY, (objects) => objects.put(item));
}

export function idbLibraryDelete(id: string): Promise<void> {
  return write(LIBRARY, (objects) => objects.delete(id));
}
