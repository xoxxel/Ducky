/**
 * `/api/ai/agent`: one turn of the assistant. The browser keeps the conversation and runs the
 * tools on the user's own designs; this route only adds the instructions and tools and asks the
 * model, so the key never leaves the server. Off unless both the key and DUCKY_PASSCODE are set.
 */
import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { env } from "../../lib/env.server.ts";
import { SYSTEM_PROMPT, TOOLS } from "./tools.ts";

const ENDPOINT = "https://api.deepseek.com/chat/completions";
const APP_ORIGIN = "https://localhost";
const MAX_BODY = 200_000;
const PER_MINUTE = 30;
const TIME_LIMIT = 90_000;

const apiKey = () => env("DEEPSEEK_API_KEY") ?? env("deep_seek");
const isConfigured = () => !!apiKey() && !!env("DUCKY_PASSCODE");

class AgentError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function passcodeMatches(given: string | null): boolean {
  const expected = env("DUCKY_PASSCODE");
  if (!expected || !given) return false;
  const hash = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(hash(given), hash(expected));
}

/** The conversation as the browser sends it: the model's own messages come back unchanged. */
const message = z.union([
  z.object({ role: z.literal("user"), content: z.string().max(60_000) }),
  z.object({
    role: z.literal("assistant"),
    content: z.string().nullable().optional(),
    reasoning_content: z.string().nullable().optional(),
    tool_calls: z
      .array(z.object({ id: z.string(), type: z.literal("function"), function: z.object({ name: z.string(), arguments: z.string() }) }))
      .optional(),
  }),
  z.object({ role: z.literal("tool"), tool_call_id: z.string(), content: z.string().max(20_000) }),
]);
const requestShape = z.object({ messages: z.array(message).min(1).max(60) });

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

async function turn(request: Request): Promise<Response> {
  if (!isConfigured()) throw new AgentError(503, "The assistant isn’t set up on this server.");
  if (!passcodeMatches(request.headers.get("x-ducky-passcode"))) throw new AgentError(401, "The passcode is missing or not right.");
  if (!allowed(request)) throw new AgentError(429, "Too many requests. Wait a minute and try again.");
  const text = await request.text();
  let raw: unknown = null;
  try {
    raw = text.length <= MAX_BODY ? JSON.parse(text) : null;
  } catch {
    raw = null;
  }
  const parsed = requestShape.safeParse(raw);
  if (!parsed.success) throw new AgentError(400, "The request isn’t valid.");

  const response = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${apiKey()}` },
    body: JSON.stringify({
      model: env("DEEPSEEK_MODEL") ?? "deepseek-flash",
      // Without thinking the assistant answers faster, and its messages need nothing extra kept.
      thinking: { type: "disabled" },
      max_tokens: 8000,
      messages: [{ role: "system", content: SYSTEM_PROMPT }, ...parsed.data.messages],
      tools: TOOLS,
    }),
    signal: AbortSignal.any([request.signal, AbortSignal.timeout(TIME_LIMIT)]),
  }).catch((error: unknown) => {
    throw new AgentError(504, error instanceof Error && error.name === "TimeoutError" ? "The assistant took too long. Try again." : "Couldn’t reach the assistant. Try again.");
  });
  const answer = (await response.json().catch(() => null)) as { choices?: { message?: unknown; finish_reason?: string }[] } | null;
  if (!response.ok || !answer?.choices?.[0]?.message) {
    // The service's own words may quote the request; only its status is logged.
    console.error("ai-agent: service answered", response.status);
    throw new AgentError(response.status === 429 ? 429 : 502, response.status === 429 ? "The assistant is busy. Try again in a minute." : "The assistant couldn’t answer. Try again.");
  }
  const choice = answer.choices[0];
  return Response.json({ message: choice.message, finish: choice.finish_reason ?? "stop" });
}

async function answer(request: Request): Promise<Response> {
  if (request.method === "OPTIONS") return new Response(null, { status: 204 });
  if (request.method === "GET") return Response.json({ configured: isConfigured() });
  try {
    return await turn(request);
  } catch (error) {
    const known = error instanceof AgentError ? error : new AgentError(500, "Something went wrong. Try again.");
    if (known !== error) console.error("ai-agent: unexpected error", error instanceof Error ? error.name : typeof error);
    return Response.json({ error: known.message }, { status: known.status });
  }
}

export async function handleAiAgent(request: Request): Promise<Response> {
  const response = await answer(request);
  response.headers.set("cache-control", "no-store");
  response.headers.set("vary", "origin");
  if (request.headers.get("origin") === APP_ORIGIN) {
    response.headers.set("access-control-allow-origin", APP_ORIGIN);
    if (request.method === "OPTIONS") {
      response.headers.set("access-control-allow-methods", "GET, POST, OPTIONS");
      response.headers.set("access-control-allow-headers", "content-type, x-ducky-passcode");
      response.headers.set("access-control-max-age", "86400");
    }
  }
  return response;
}
