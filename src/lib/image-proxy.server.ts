/**
 * `/api/fetch-image`: downloads a picture linked from a `.ducky` file for a browser that isn't
 * allowed to read it itself (CORS). The site is public, so this only ever fetches pictures:
 * https only, public addresses only (checked on every connection, redirects included), at most
 * 10 MB, and a few requests a minute per visitor.
 */
import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";

const MAX_BYTES = 10 * 1024 * 1024;
const MAX_REDIRECTS = 3;
const TIMEOUT = 15_000;
const PER_MINUTE = 40;
const PICTURE = /^image\/(png|jpeg|webp|gif|avif|svg\+xml)$/i;
/** Where the Android app's pages live (Capacitor's default). */
const APP_ORIGIN = "https://localhost";

class ProxyError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function ipv4Parts(address: string): number[] | null {
  const parts = address.split(".").map(Number);
  return parts.length === 4 && parts.every((part) => Number.isInteger(part) && part >= 0 && part <= 255) ? parts : null;
}

/** False for loopback, private, link-local, shared, multicast and reserved ranges. */
export function isPublicAddress(address: string): boolean {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  if (mapped) return isPublicAddress(mapped[1]!);
  if (isIP(address) === 4) {
    const [a, b] = ipv4Parts(address)!;
    if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
    if (a === 100 && b! >= 64 && b! <= 127) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b! >= 16 && b! <= 31) return false;
    if (a === 192 && (b === 168 || b === 0)) return false;
    if (a === 198 && (b === 18 || b === 19)) return false;
    return true;
  }
  if (isIP(address) === 6) {
    const lower = address.toLowerCase();
    if (lower === "::" || lower === "::1") return false;
    if (/^f[cd]/.test(lower) || /^fe[89ab]/.test(lower) || lower.startsWith("ff")) return false;
    if (lower.startsWith("64:ff9b:") || lower.startsWith("2001:db8")) return false;
    return true;
  }
  return false;
}

type LookupCallback = (error: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void;

/** Resolves a host and refuses it if any of its addresses is not public. */
function safeLookup(hostname: string, options: { all?: boolean }, callback: LookupCallback) {
  dnsLookup(hostname, { all: true }, (error, addresses) => {
    if (error) return callback(error, "");
    if (!addresses.length || !addresses.every((entry) => isPublicAddress(entry.address))) {
      return callback(Object.assign(new Error("That address isn't public."), { code: "ENOTPUBLIC" }), "");
    }
    if (options.all) callback(null, addresses);
    else callback(null, addresses[0]!.address, addresses[0]!.family);
  });
}

function checkUrl(value: string): URL {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ProxyError(400, "That isn't a link.");
  }
  if (url.protocol !== "https:") throw new ProxyError(400, "Only https links can be downloaded.");
  if (url.username || url.password) throw new ProxyError(400, "Links with a user name aren't allowed.");
  if (url.port && url.port !== "443") throw new ProxyError(400, "Only the standard https port is allowed.");
  if (isIP(url.hostname.replace(/^\[|\]$/g, "")) && !isPublicAddress(url.hostname.replace(/^\[|\]$/g, ""))) {
    throw new ProxyError(400, "That address isn't public.");
  }
  return url;
}

function download(url: URL, redirects = 0): Promise<{ bytes: Buffer; type: string }> {
  return new Promise((resolve, reject) => {
    const request = httpsRequest(
      url,
      {
        method: "GET",
        lookup: safeLookup as never,
        timeout: TIMEOUT,
        headers: { accept: "image/*", "user-agent": "DuckyImageFetcher/1.0 (+https://github.com/xoxxel/Ducky)" },
      },
      (response) => {
        const status = response.statusCode ?? 0;
        if (status >= 300 && status < 400 && response.headers.location) {
          response.resume();
          if (redirects >= MAX_REDIRECTS) return reject(new ProxyError(502, "The link redirects too many times."));
          try {
            resolve(download(checkUrl(new URL(response.headers.location, url).href), redirects + 1));
          } catch (error) {
            reject(error);
          }
          return;
        }
        const type = String(response.headers["content-type"] ?? "").split(";")[0]!.trim();
        if (status !== 200) {
          response.resume();
          return reject(new ProxyError(502, `The link answered ${status}.`));
        }
        if (!PICTURE.test(type)) {
          response.resume();
          return reject(new ProxyError(415, "The link isn't a picture."));
        }
        if (Number(response.headers["content-length"] ?? 0) > MAX_BYTES) {
          response.destroy();
          return reject(new ProxyError(413, "The picture is larger than 10 MB."));
        }
        const chunks: Buffer[] = [];
        let size = 0;
        response.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > MAX_BYTES) {
            response.destroy();
            reject(new ProxyError(413, "The picture is larger than 10 MB."));
            return;
          }
          chunks.push(chunk);
        });
        response.on("end", () => resolve({ bytes: Buffer.concat(chunks), type }));
        response.on("error", () => reject(new ProxyError(502, "The download broke off.")));
      },
    );
    request.on("timeout", () => request.destroy(new ProxyError(504, "The link took too long to answer.")));
    request.on("error", (error) =>
      reject(error instanceof ProxyError ? error : new ProxyError(502, (error as NodeJS.ErrnoException).code === "ENOTPUBLIC" ? "That address isn't public." : "Couldn’t reach that link.")),
    );
    request.end();
  });
}

/* A rough limit per instance: enough to stop a loop, not a determined attacker. */
const visits = new Map<string, { count: number; until: number }>();
function allowed(request: Request): boolean {
  const who = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const now = Date.now();
  if (visits.size > 5000) visits.clear();
  const visit = visits.get(who);
  if (!visit || visit.until < now) {
    visits.set(who, { count: 1, until: now + 60_000 });
    return true;
  }
  visit.count += 1;
  return visit.count <= PER_MINUTE;
}

async function answer(request: Request): Promise<Response> {
  if (request.method === "OPTIONS") return new Response(null, { status: 204 });
  if (request.method !== "POST") return Response.json({ error: "Use POST with { url }." }, { status: 405 });
  try {
    if (!allowed(request)) throw new ProxyError(429, "Too many downloads. Wait a minute.");
    const text = await request.text();
    let url: unknown;
    try {
      url = text.length <= 4096 ? (JSON.parse(text) as { url?: unknown }).url : undefined;
    } catch {
      url = undefined;
    }
    if (typeof url !== "string") throw new ProxyError(400, "Send { \"url\": \"https://…\" }.");
    const { bytes, type } = await download(checkUrl(url));
    // An SVG is only ever drawn as a picture, but don't let it run as a page on this site.
    return new Response(new Uint8Array(bytes), {
      headers: { "content-type": type, "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'", "x-content-type-options": "nosniff" },
    });
  } catch (error) {
    const known = error instanceof ProxyError ? error : new ProxyError(502, "Couldn’t download that picture.");
    return Response.json({ error: known.message }, { status: known.status });
  }
}

export async function handleFetchImage(request: Request): Promise<Response> {
  const response = await answer(request);
  response.headers.set("cache-control", "no-store");
  response.headers.set("vary", "origin");
  if (request.headers.get("origin") === APP_ORIGIN) {
    response.headers.set("access-control-allow-origin", APP_ORIGIN);
    if (request.method === "OPTIONS") {
      response.headers.set("access-control-allow-methods", "POST, OPTIONS");
      response.headers.set("access-control-allow-headers", "content-type");
      response.headers.set("access-control-max-age", "86400");
    }
  }
  return response;
}
