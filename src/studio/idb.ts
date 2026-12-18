import { assetPathsOf, withAssetPaths, withPictures } from "@/studio/ducky-file";
import type { LibraryItem, ProjectRecord } from "@/studio/types";

const DB_NAME = "northline";
const STORE = "projects";
/** Reusable components, shared by every design on this device. */
const LIBRARY = "library";
/** Every picture used by a design, stored once under `assets/<hash>.<ext>`. Designs keep only the path. */
const ASSETS = "assets";

/** Earlier copies of designs, so a change (an import, an editing session, an AI edit) can be undone. */
const VERSIONS = "versions";
/** Copies kept per design; the oldest go first. */
export const VERSIONS_KEPT = 20;

export type Asset = { id: string; src: string; createdAt: number };
/** What made the change that came after this copy was saved. */
export type VersionSource = "import" | "edit" | "restore" | "agent";
export type Version = { id: string; projectId: string; createdAt: number; source: VersionSource; record: ProjectRecord };

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 4);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(VERSIONS)) db.createObjectStore(VERSIONS, { keyPath: "id" }).createIndex("projectId", "projectId");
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
    const tx = db.transaction([STORE, ASSETS, VERSIONS], "readwrite");
    const done = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Could not delete"));
      tx.onabort = () => reject(tx.error ?? new Error("Delete aborted"));
    });
    const rows = (await requestResult(tx.objectStore(STORE).getAll())) as ProjectRecord[];
    const versions = (await requestResult(tx.objectStore(VERSIONS).getAll())) as Version[];
    const used = [...rows, ...versions.map((version) => version.record)].some((row) => assetPathsOf(row).includes(id));
    if (!used) tx.objectStore(ASSETS).delete(id);
    await done;
    if (!used) knownAssets.delete(id);
    return !used;
  } finally {
    db.close();
  }
}

/** Deletes a design and its earlier copies. */
export async function idbDelete(id: string): Promise<void> {
  const db = await openDb();
  try {
    const tx = db.transaction([STORE, VERSIONS], "readwrite");
    const done = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Could not delete"));
      tx.onabort = () => reject(tx.error ?? new Error("Delete aborted"));
    });
    tx.objectStore(STORE).delete(id);
    const versions = tx.objectStore(VERSIONS);
    const keys = await requestResult(versions.index("projectId").getAllKeys(id));
    for (const key of keys) versions.delete(key);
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

/** Keeps a copy of a design as it is now, dropping the oldest copies past VERSIONS_KEPT. */
export async function idbVersionAdd(record: ProjectRecord, source: VersionSource): Promise<void> {
  const { design, assets } = await withAssetPaths(record);
  const fresh = [...assets].filter(([id]) => !knownAssets.has(id));
  const db = await openDb();
  try {
    const tx = db.transaction([VERSIONS, ASSETS], "readwrite");
    const done = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Could not save"));
      tx.onabort = () => reject(tx.error ?? new Error("Save aborted"));
    });
    const now = Date.now();
    for (const [id, src] of fresh) tx.objectStore(ASSETS).put({ id, src, createdAt: now } satisfies Asset);
    const versions = tx.objectStore(VERSIONS);
    versions.put({ id: crypto.randomUUID(), projectId: record.id, createdAt: now, source, record: design } satisfies Version);
    const older = ((await requestResult(versions.index("projectId").getAll(record.id))) as Version[]).sort((a, b) => b.createdAt - a.createdAt);
    for (const version of older.slice(VERSIONS_KEPT)) versions.delete(version.id);
    await done;
  } finally {
    db.close();
  }
  for (const [id] of fresh) knownAssets.add(id);
}

/** A design's earlier copies, newest first, with their pictures put back. */
export async function idbVersions(projectId: string): Promise<Version[]> {
  const db = await openDb();
  try {
    const tx = db.transaction([VERSIONS, ASSETS], "readonly");
    const rows = (await requestResult(tx.objectStore(VERSIONS).index("projectId").getAll(projectId))) as Version[];
    const paths = new Set(rows.flatMap((row) => assetPathsOf(row.record)));
    const pictures = new Map<string, string>();
    await Promise.all(
      [...paths].map(async (path) => {
        const asset = (await requestResult(tx.objectStore(ASSETS).get(path))) as Asset | undefined;
        if (asset) pictures.set(path, asset.src);
      }),
    );
    return rows.sort((a, b) => b.createdAt - a.createdAt).map((row) => ({ ...row, record: withPictures(row.record, pictures) }));
  } finally {
    db.close();
  }
}
