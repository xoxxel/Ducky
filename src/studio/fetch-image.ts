/**
 * Downloads a picture linked from a `.ducky` file. Many sites don't let a page read their pictures
 * (CORS), so the browser asks the site directly first and then through Ducky's server
 * (`/api/fetch-image`). The Android app has no such limit: it downloads natively, and uses the
 * site's server only if that fails.
 */
import { CapacitorHttp } from "@capacitor/core";
import { bytesToDataUrl, MAX_PICTURE_BYTES, sniffPicture } from "@/studio/ducky-file";
import { isNativeApp } from "@/studio/device-files";

/** Empty on the website (same address); the Android app calls the site. */
const PROXY = `${import.meta.env?.VITE_DUCKY_API_URL ?? ""}/api/fetch-image`;
const TIMEOUT = 20_000;

function toPicture(bytes: Uint8Array, type: string | null): string {
  if (bytes.length > MAX_PICTURE_BYTES) throw new Error("The picture is larger than 10 MB.");
  const mime = sniffPicture(bytes) ?? (type?.startsWith("image/") ? type.split(";")[0]!.trim() : undefined);
  if (!mime) throw new Error("The link isn't a picture.");
  return bytesToDataUrl(bytes, mime);
}

async function viaFetch(url: string, init: RequestInit = {}): Promise<string> {
  const response = await fetch(url, { credentials: "omit", referrerPolicy: "no-referrer", ...init, signal: AbortSignal.timeout(TIMEOUT) });
  if (!response.ok) throw new Error(`The link answered ${response.status}.`);
  return toPicture(new Uint8Array(await response.arrayBuffer()), response.headers.get("content-type"));
}

function viaServer(url: string): Promise<string> {
  return viaFetch(PROXY, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url }) });
}

async function viaNative(url: string): Promise<string> {
  const response = await CapacitorHttp.get({ url, responseType: "blob", connectTimeout: TIMEOUT, readTimeout: TIMEOUT });
  if (response.status < 200 || response.status >= 300 || typeof response.data !== "string") throw new Error(`The link answered ${response.status}.`);
  const binary = atob(response.data);
  const type = Object.entries(response.headers ?? {}).find(([key]) => key.toLowerCase() === "content-type")?.[1] ?? null;
  return toPicture(Uint8Array.from(binary, (character) => character.charCodeAt(0)), type);
}

export async function fetchImage(url: string): Promise<string> {
  try {
    return isNativeApp() ? await viaNative(url) : await viaFetch(url);
  } catch {
    return viaServer(url);
  }
}
