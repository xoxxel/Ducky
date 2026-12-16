/** The only file that knows the image service. Its errors never quote the service or the settings. */
import { env } from "../../lib/env.server.ts";

export type ErrorCode =
  | "bad_request"
  | "bad_passcode"
  | "rejected"
  | "busy"
  | "provider_error"
  | "not_configured"
  | "timeout";

export class ImageError extends Error {
  readonly code: ErrorCode;
  constructor(code: ErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

/** Shapes the service was seen to keep. It decides the number of pixels itself (about 1.6 million). */
const SIZES = [
  { width: 1024, height: 1024 },
  { width: 1024, height: 1280 },
  { width: 1024, height: 1792 },
  { width: 1792, height: 1024 },
];
/** A picture normally takes 20 to 45 seconds. */
const TIME_LIMIT = 180_000;
const DOWNLOAD_LIMIT = 60_000;
/** Vercel refuses answers over 4.5 MB. */
export const MAX_BYTES = 4_400_000;
/** Without a browser's name the service answers 403. */
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

export type Picture = { bytes: Uint8Array<ArrayBuffer>; type: "image/jpeg" | "image/png" | "image/webp" };

function settings() {
  const key = env("IMAGE_API_KEY");
  const url = env("IMAGE_API_URL");
  const model = env("IMAGE_API_MODEL");
  return key && url && model ? { key, url: url.replace(/\/+$/, ""), model } : null;
}

export const serviceReady = (): boolean => settings() !== null;

export function closestSize(width: number, height: number): { width: number; height: number } {
  const distance = (size: { width: number; height: number }) => Math.abs(Math.log((size.width / size.height) * (height / width)));
  return SIZES.reduce((best, size) => (distance(size) < distance(best) ? size : best));
}

function typeOf(bytes: Uint8Array): Picture["type"] | null {
  const starts = (text: string, at = 0) => [...text].every((letter, index) => bytes[at + index] === letter.charCodeAt(0));
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes[0] === 0x89 && starts("PNG", 1)) return "image/png";
  if (starts("RIFF") && starts("WEBP", 8)) return "image/webp";
  return null;
}

async function errorFrom(response: Response): Promise<ImageError> {
  const body = (await response.text().catch(() => "")).slice(0, 4000);
  const { status } = response;
  console.error(`ai-image: the image service answered ${status}`);
  if (status === 429 || status === 402 || /insufficient_(quota|balance)|quota_exceeded/i.test(body)) {
    return new ImageError("busy", "The image service is at its limit. Wait a minute and try again.");
  }
  if ((status === 400 || status === 422) && /moderation|content_policy|policy_violation|safety/i.test(body)) {
    return new ImageError("rejected", "The image service didn’t accept this subject. Describe it differently.");
  }
  if (status === 408 || status === 504) return new ImageError("timeout", "The image service took too long. Try again.");
  return new ImageError("provider_error", "The image service couldn’t make this picture. Try again in a moment.");
}

async function download(address: string, service: string, signal: AbortSignal): Promise<Uint8Array<ArrayBuffer>> {
  const url = new URL(address);
  // The service's guide names no separate image host, so only its own is trusted.
  if (url.protocol !== "https:" || url.host !== new URL(service).host) {
    console.error("ai-image: the picture is on an unknown host");
    throw new ImageError("provider_error", "The image service sent the picture from an unknown address.");
  }
  const response = await fetch(url, {
    headers: { "user-agent": USER_AGENT },
    redirect: "error",
    signal: AbortSignal.any([signal, AbortSignal.timeout(DOWNLOAD_LIMIT)]),
  });
  if (!response.ok) throw await errorFrom(response);
  return new Uint8Array(await response.arrayBuffer());
}

/** Makes one picture. Never retries: every attempt costs money. */
export async function makePicture(prompt: string, size: { width: number; height: number }, cancelled: AbortSignal): Promise<Picture> {
  const service = settings();
  if (!service) throw new ImageError("not_configured", "Image generation isn’t set up on this server.");
  const timer = AbortSignal.timeout(TIME_LIMIT);
  const signal = AbortSignal.any([cancelled, timer]);
  try {
    const response = await fetch(`${service.url}/images/generations`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${service.key}`,
        "user-agent": USER_AGENT,
      },
      body: JSON.stringify({ model: service.model, prompt, n: 1, size: `${size.width}x${size.height}` }),
      signal,
    });
    if (!response.ok) throw await errorFrom(response);
    const answer = (await response.json()) as { data?: { b64_json?: string; url?: string }[] };
    const item = answer.data?.[0];
    const bytes = item?.b64_json
      ? new Uint8Array(Buffer.from(item.b64_json, "base64"))
      : item?.url
        ? await download(item.url, service.url, signal)
        : null;
    const type = bytes && typeOf(bytes);
    if (!bytes || !type) throw new ImageError("provider_error", "The image service didn’t send a picture. Try again.");
    if (bytes.length > MAX_BYTES) throw new ImageError("provider_error", "The picture is too large to send. Try a simpler subject.");
    return { bytes, type };
  } catch (error) {
    if (error instanceof ImageError) throw error;
    if (timer.aborted || (error instanceof DOMException && error.name === "TimeoutError")) {
      throw new ImageError("timeout", "The image service took too long. Try again.");
    }
    if (!cancelled.aborted) console.error("ai-image: the image service could not be reached");
    throw new ImageError("provider_error", "Couldn’t reach the image service. Try again in a moment.");
  }
}
