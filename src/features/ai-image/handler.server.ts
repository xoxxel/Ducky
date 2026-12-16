/** `/api/ai/image`: who may ask, what they may ask for, and what they get back. */
import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { env } from "../../lib/env.server.ts";
import { TONES, USES } from "./context.ts";
import { areaBeforeCrop, buildPrompt } from "./prompt.ts";
import { closestSize, ImageError, makePicture, serviceReady, type ErrorCode } from "./provider.server.ts";
import { selectSkill, skillById } from "./skills/index.ts";

const STATUS: Record<ErrorCode, number> = {
  bad_request: 400,
  bad_passcode: 401,
  rejected: 422,
  busy: 429,
  provider_error: 502,
  not_configured: 503,
  timeout: 504,
};

/** Where the Android app's pages live (Capacitor's default). The site itself needs no CORS. */
const APP_ORIGIN = "https://localhost";
const MAX_BODY = 8_000;

const side = z.number().min(1).max(10_000);
const part = z.number().min(0).max(1);
/** Longest text of a style made by the user. */
const MAX_LOOK = 1500;
const color = z.string().regex(/^#[\da-f]{6}$/i);
const requestShape = z.object({
  skill: z.string().max(60).default("auto"),
  /** The text of the user's own style, instead of `skill`. */
  look: z.string().trim().min(1).max(MAX_LOOK).optional(),
  /** On one flat color, for the browser to remove. */
  cutout: z.boolean().default(false),
  subject: z.string().trim().min(1).max(500),
  context: z.object({
    width: side,
    height: side,
    use: z.enum(USES),
    tone: z.enum(TONES),
    mainColor: color,
    accentColor: color,
    freeArea: z.object({ x: part, y: part, w: part, h: part }),
  }),
});

const isConfigured = (): boolean => serviceReady() && !!env("DUCKY_PASSCODE");

function passcodeMatches(given: string | null): boolean {
  const expected = env("DUCKY_PASSCODE");
  if (!expected || !given) return false;
  const hash = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(hash(given), hash(expected));
}

async function readRequest(request: Request): Promise<z.infer<typeof requestShape>> {
  const text = await request.text();
  let raw: unknown = null;
  if (text.length <= MAX_BODY) {
    try {
      raw = JSON.parse(text);
    } catch {
      raw = null;
    }
  }
  const parsed = requestShape.safeParse(raw);
  if (parsed.success) return parsed.data;
  const where = parsed.error.issues[0]?.path.join(".");
  if (where === "subject") throw new ImageError("bad_request", "Describe the picture in 1 to 500 characters.");
  throw new ImageError("bad_request", where ? `“${where}” is missing or not valid.` : "The request isn’t valid.");
}

async function generate(request: Request): Promise<Response> {
  if (!isConfigured()) throw new ImageError("not_configured", "Image generation isn’t set up on this server.");
  if (!passcodeMatches(request.headers.get("x-ducky-passcode"))) {
    throw new ImageError("bad_passcode", "The passcode is missing or not right.");
  }
  const { skill: wanted, look, cutout, subject, context } = await readRequest(request);
  const skill = look ? { id: "own", prompt: look } : wanted === "auto" ? selectSkill(context) : skillById(wanted);
  if (!skill) throw new ImageError("bad_request", `There is no skill called “${wanted}”.`);
  const size = closestSize(context.width, context.height);
  const prompt = buildPrompt(skill.prompt, subject, { ...context, freeArea: areaBeforeCrop(context.freeArea, context, size) }, cutout);
  const { bytes, type } = await makePicture(prompt, size, request.signal);
  return new Response(bytes, { headers: { "content-type": type, "x-ducky-skill": skill.id } });
}

async function answer(request: Request): Promise<Response> {
  if (request.method === "OPTIONS") return new Response(null, { status: 204 });
  if (request.method === "GET") return Response.json({ configured: isConfigured() });
  try {
    return await generate(request);
  } catch (error) {
    const known = error instanceof ImageError ? error : new ImageError("provider_error", "Something went wrong. Try again.");
    if (known !== error) console.error("ai-image: unexpected error", error instanceof Error ? error.name : typeof error);
    return Response.json({ error: { code: known.code, message: known.message } }, { status: STATUS[known.code] });
  }
}

export async function handleAiImage(request: Request): Promise<Response> {
  const response = await answer(request);
  response.headers.set("cache-control", "no-store");
  response.headers.set("vary", "origin");
  if (request.headers.get("origin") === APP_ORIGIN) {
    response.headers.set("access-control-allow-origin", APP_ORIGIN);
    response.headers.set("access-control-expose-headers", "x-ducky-skill");
    if (request.method === "OPTIONS") {
      response.headers.set("access-control-allow-methods", "GET, POST, OPTIONS");
      response.headers.set("access-control-allow-headers", "content-type, x-ducky-passcode");
      response.headers.set("access-control-max-age", "86400");
    }
  }
  return response;
}
