/** Browser side of the API: the request, the stored passcode, and fitting the picture to its place. */
import type { PictureContext } from "./context.ts";
import { cutOut } from "./cutout.ts";

/** Empty on the website (same address); the Android app has no server of its own and calls the site. */
const API = `${import.meta.env?.VITE_DUCKY_API_URL ?? ""}/api/ai/image`;
const PASSCODE_KEY = "ducky.ai.passcode";
const MAX_WIDTH = 2160;

export class RequestError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

const OFFLINE = "You’re offline. Connect to the internet and try again.";
const unreachable = () =>
  new RequestError("offline", navigator.onLine ? "Couldn’t reach Ducky’s server. Check your connection and try again." : OFFLINE);

export function readPasscode(): string {
  try {
    return localStorage.getItem(PASSCODE_KEY) ?? "";
  } catch {
    return "";
  }
}

export function savePasscode(passcode: string | null) {
  try {
    if (passcode) localStorage.setItem(PASSCODE_KEY, passcode);
    else localStorage.removeItem(PASSCODE_KEY);
  } catch {
    /* private mode */
  }
}

/** False only when the server says so; a failed check must not hide the form. */
export async function isConfigured(): Promise<boolean> {
  try {
    const response = await fetch(API);
    const answer = (await response.json()) as { configured?: boolean };
    return answer.configured !== false;
  } catch {
    return true;
  }
}

export async function requestPicture(
  input: { skill: string; look?: string; cutout: boolean; subject: string; context: PictureContext },
  passcode: string,
  signal: AbortSignal,
): Promise<Blob> {
  if (!navigator.onLine) throw unreachable();
  // Request headers can't hold other letters, e.g. from a Persian keyboard.
  if (!/^[\x21-\x7e]+$/.test(passcode)) throw new RequestError("bad_passcode", "The passcode only has English letters, digits and signs.");
  try {
    const response = await fetch(API, {
      method: "POST",
      headers: { "content-type": "application/json", "x-ducky-passcode": passcode },
      body: JSON.stringify(input),
      signal,
    });
    if (response.ok && response.headers.get("content-type")?.startsWith("image/")) {
      return await response.blob();
    }
    const answer = (await response.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
    throw new RequestError(answer?.error?.code ?? "provider_error", answer?.error?.message ?? "The server couldn’t make the picture. Try again.");
  } catch (error) {
    if (error instanceof RequestError || signal.aborted) throw error;
    throw unreachable();
  }
}

type Sides = { width: number; height: number };

/** The largest centered area of `source` in the wanted shape, and whole pixels to draw it at. */
export function planCrop(source: Sides, wanted: Sides): { x: number; y: number; width: number; height: number; out: Sides } {
  const ratio = wanted.width / wanted.height;
  const width = Math.min(source.width, source.height * ratio);
  const height = width / ratio;
  const limit = Math.min(width, MAX_WIDTH);
  let out = { width: Math.max(1, Math.round(limit)), height: Math.max(1, Math.round(limit / ratio)) };
  const [w, h] = [Math.round(wanted.width), Math.round(wanted.height)];
  // Measured heights carry rounding noise, e.g. 439.99999.
  if (Math.abs(w - wanted.width) < 0.001 && Math.abs(h - wanted.height) < 0.001) {
    const divisor = (a: number, b: number): number => (b ? divisor(b, a % b) : a);
    const unit = divisor(w, h);
    const steps = Math.max(1, Math.min(Math.round(limit / (w / unit)), Math.floor(MAX_WIDTH / (w / unit))));
    // A multiple of the simplest form (4:5, 9:16…) has exactly the wanted shape, with nothing to round.
    if ((w / unit) * steps <= MAX_WIDTH) out = { width: (w / unit) * steps, height: (h / unit) * steps };
  }
  return { x: (source.width - width) / 2, y: (source.height - height) / 2, width, height, out };
}

/**
 * Crops, never stretches, and embeds the result: designs can only hold pictures as data URLs.
 * With `behind` null the background is removed as well and only the subject is left; `part` says
 * which fraction of the wanted area that is, or is null when there was no plain background.
 */
export async function cropPicture(picture: Blob, wanted: Sides, behind: string | null): Promise<{ src: string; part: { x: number; y: number; w: number; h: number } | null }> {
  const bitmap = await createImageBitmap(picture);
  try {
    const plan = planCrop(bitmap, wanted);
    const canvas = document.createElement("canvas");
    canvas.width = plan.out.width;
    canvas.height = plan.out.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("No canvas");
    if (behind) {
      ctx.fillStyle = behind;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, plan.x, plan.y, plan.width, plan.height, 0, 0, canvas.width, canvas.height);
    const { width, height } = canvas;
    const pixels = behind ? null : ctx.getImageData(0, 0, width, height);
    const box = pixels && cutOut(pixels.data, width, height);
    if (!pixels || !box) return { src: canvas.toDataURL("image/jpeg", 0.92), part: null };
    canvas.width = box.w;
    canvas.height = box.h;
    ctx.putImageData(pixels, -box.x, -box.y);
    // Browsers that can't write WebP give a PNG here, which is only larger.
    return { src: canvas.toDataURL("image/webp", 0.92), part: { x: box.x / width, y: box.y / height, w: box.w / width, h: box.h / height } };
  } finally {
    bitmap.close();
  }
}

/** Average color of a loaded picture. */
export function averageColor(image: HTMLImageElement | null): string | null {
  if (!image?.complete || !image.naturalWidth) return null;
  const edge = 32;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = edge;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(image, 0, 0, edge, edge);
  const { data } = ctx.getImageData(0, 0, edge, edge);
  const sum = [0, 0, 0];
  for (let at = 0; at < data.length; at += 4) for (const channel of [0, 1, 2]) sum[channel]! += data[at + channel]!;
  return `#${sum.map((total) => Math.round(total / (edge * edge)).toString(16).padStart(2, "0")).join("")}`;
}
