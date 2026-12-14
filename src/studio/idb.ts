import type { ProjectRecord } from "@/studio/types";

const DB_NAME = "northline";
const STORE = "projects";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "id" });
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

export async function idbAll(): Promise<ProjectRecord[]> {
  const db = await openDb();
  try {
    const tx = db.transaction(STORE, "readonly");
    const rows = await requestResult(tx.objectStore(STORE).getAll());
    return rows ?? [];
  } finally {
    db.close();
  }
}

export async function idbPut(record: ProjectRecord): Promise<void> {
  const db = await openDb();
  try {
    const tx = db.transaction(STORE, "readwrite");
    const done = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Could not save"));
      tx.onabort = () => reject(tx.error ?? new Error("Save aborted"));
    });
    tx.objectStore(STORE).put(record);
    await done;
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
