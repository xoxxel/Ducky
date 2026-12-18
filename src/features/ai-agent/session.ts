/**
 * The assistant in the browser. It works on one project (a folder) or one design: each turn goes
 * to the server, which asks the model; the model's tool calls are checked and carried out here, on
 * the user's own designs. Every design is kept as a version before its first change, and the last
 * run can be undone as a whole.
 */
import { create } from "zustand";
import { readPasscode, requestPicture, savePasscode } from "@/features/ai-image/client";
import type { Tone, Use } from "@/features/ai-image/context";
import { fetchImage } from "@/studio/fetch-image";
import { checkPost, postSlideId } from "@/studio/kardano/post-file";
import { DEFAULT_THEME, THEMES, type Theme } from "@/studio/kardano/posts";
import { shrinkPicture, useStudio } from "@/studio/store";
import type { DesignDoc, Layer, ProjectRecord, TextLayer } from "@/studio/types";
import { ARGUMENTS, MAX_PICTURES, MAX_STEPS, type ToolName } from "./tools.ts";

const API = `${import.meta.env?.VITE_DUCKY_API_URL ?? ""}/api/ai/agent`;

export type Scope = { kind: "folder" | "design"; id: string };
export type Line = { kind: "user" | "assistant" | "action" | "error"; text: string };

type ToolCall = { id: string; type: "function"; function: { name: string; arguments: string } };
type Message =
  | { role: "user"; content: string }
  | { role: "assistant"; content?: string | null; tool_calls?: ToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };

/** What the last run changed, to put back. */
type Undo = { folderName: string | null; before: ProjectRecord[]; changed: string[]; added: string[]; removed: string[] };

type AgentState = {
  /** The open panel's project; null when it is closed. */
  scope: Scope | null;
  /** What the conversation is about; it stays when the panel is closed. */
  topic: Scope | null;
  lines: Line[];
  messages: Message[];
  busy: boolean;
  needsPasscode: boolean;
  configured: boolean;
  undo: Undo | null;
};

export const useAgent = create<AgentState>(() => ({
  scope: null,
  topic: null,
  lines: [],
  messages: [],
  busy: false,
  needsPasscode: false,
  configured: true,
  undo: null,
}));

let controller: AbortController | null = null;

export function openAgent(scope: Scope) {
  const current = useAgent.getState().topic;
  // Another project starts a new conversation; the same one carries on.
  if (current?.kind !== scope.kind || current.id !== scope.id) {
    controller?.abort();
    useAgent.setState({ topic: scope, lines: [], messages: [], busy: false, undo: null });
  }
  useAgent.setState({ scope, needsPasscode: !readPasscode() });
  void fetch(API)
    .then((response) => response.json() as Promise<{ configured?: boolean }>)
    .then((answer) => useAgent.setState({ configured: answer.configured !== false }))
    .catch(() => {});
}

export function closeAgent() {
  useAgent.setState({ scope: null });
}

export function stopAgent() {
  controller?.abort();
}

/* ---------- the project as the model sees it ---------- */

const numbered = (list: ProjectRecord[]) => list.length > 0 && list.every((project) => /^\d+\s/.test(project.title));

/** The designs the assistant may touch, slides in their order. */
export function designsIn(scope: Scope): ProjectRecord[] {
  const { projects } = useStudio.getState();
  if (scope.kind === "design") return projects.filter((project) => project.id === scope.id);
  const list = projects.filter((project) => project.folderId === scope.id);
  return numbered(list) ? [...list].sort((a, b) => a.title.localeCompare(b.title, "en", { numeric: true })) : list;
}

export function scopeName(scope: Scope): string {
  const { folders, projects } = useStudio.getState();
  return scope.kind === "folder" ? (folders.find((folder) => folder.id === scope.id)?.name ?? "Folder") : (projects.find((project) => project.id === scope.id)?.title ?? "Design");
}

function textLayers(layers: Layer[]): TextLayer[] {
  return layers.flatMap((layer) => (layer.type === "text" ? [layer] : layer.type === "group" ? textLayers(layer.children as Layer[]) : []));
}

function describe(scope: Scope): string {
  const designs = designsIn(scope).map((design) => ({
    id: design.id,
    title: design.title,
    size: `${design.width}x${design.height}`,
    texts: textLayers(design.layers)
      .filter((layer) => layer.text.trim())
      .map((layer) => ({ id: layer.id, text: layer.text.slice(0, 600) })),
  }));
  return JSON.stringify({ [scope.kind === "folder" ? "project" : "design"]: scopeName(scope), working_on: scope.kind === "folder" ? "a project (folder)" : "one design", designs });
}

/* ---------- carrying out tool calls ---------- */

class ToolError extends Error {}

type Run = { scope: Scope; undo: Undo; kept: Set<string>; pictures: number; signal: AbortSignal; passcode: string };

function own(run: Run, id: string): ProjectRecord {
  const design = designsIn(run.scope).find((item) => item.id === id);
  if (!design) throw new ToolError(`There is no design “${id}” in this ${run.scope.kind === "folder" ? "project" : "conversation"}. Use the ids from the project JSON.`);
  return design;
}

/** The copy before the assistant's first change, both as a version and for undo. */
async function keep(run: Run, design: ProjectRecord) {
  if (run.kept.has(design.id)) return;
  run.kept.add(design.id);
  run.undo.changed.push(design.id);
  await useStudio.getState().keepVersions([design.id], "agent");
}

const toneOf = (theme: Theme): Tone => (theme === "orange" ? "color" : theme);

async function blobToDataUrl(blob: Blob): Promise<string> {
  return await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("The picture couldn’t be read."));
    reader.readAsDataURL(blob);
  });
}

async function slidePicture(run: Run, slide: { template: string; theme?: string; image?: { url?: string; generate?: string } }, number: number, notes: string[]): Promise<string | null> {
  const { url, generate } = slide.image ?? {};
  if (url) {
    try {
      return await shrinkPicture(await fetchImage(url));
    } catch {
      notes.push(`Slide ${number}: the picture link couldn’t be downloaded, so the slide has no picture.`);
    }
  }
  if (!generate?.trim()) return null;
  if (run.pictures >= MAX_PICTURES) {
    notes.push(`Slide ${number}: no picture was made; at most ${MAX_PICTURES} are made per request.`);
    return null;
  }
  run.pictures += 1;
  const template = slide.template as keyof typeof DEFAULT_THEME;
  const theme = (slide.theme && slide.theme in THEMES ? slide.theme : (DEFAULT_THEME[template] ?? "orange")) as Theme;
  const colors = THEMES[theme];
  try {
    const blob = await requestPicture(
      {
        skill: "auto",
        cutout: false,
        subject: generate.trim().slice(0, 500),
        context: {
          width: 1080,
          height: template === "reel" ? 1920 : 1080,
          use: (template as Use) ?? "generic",
          tone: toneOf(theme),
          mainColor: colors.base,
          accentColor: /^#[0-9a-f]{6}$/i.test(colors.accent) ? colors.accent.toLowerCase() : colors.base,
          freeArea: { x: 0, y: 0, w: 1, h: 1 },
        },
      },
      run.passcode,
      run.signal,
    );
    return await shrinkPicture(await blobToDataUrl(blob));
  } catch (error) {
    if (run.signal.aborted) throw error;
    notes.push(`Slide ${number}: the picture couldn’t be made (${error instanceof Error ? error.message : "error"}).`);
    return null;
  }
}

async function writePost(run: Run, slides: Record<string, unknown>[]): Promise<string> {
  if (run.scope.kind !== "folder") throw new ToolError("write_post only works on a whole project, not on one design.");
  const studio = useStudio.getState();
  const folderId = run.scope.id;
  const existing = designsIn(run.scope);
  const notes: string[] = [];
  const raw = slides.map((slide) => ({ ...slide })) as (Record<string, unknown> & { template: string; theme?: string; image?: { url?: string; generate?: string } })[];
  for (const [index, slide] of raw.entries()) {
    const src = await slidePicture(run, slide, index + 1, notes);
    if (src) slide.image = { src } as never;
    else delete slide.image;
    if (Array.isArray(slide.sides)) for (const side of slide.sides as Record<string, unknown>[]) delete side.image;
  }
  const { post, problems } = checkPost({ title: scopeName(run.scope), slides: raw }, scopeName(run.scope));
  const { makePost } = await import("@/studio/kardano/make");
  const made = await makePost({ ...post, id: folderId });
  // Slide N takes the place of the project's slide N, so it is updated rather than copied.
  const ids = made.projects.map((_, index) => (folderId.startsWith("post-") ? postSlideId({ id: folderId }, index) : (existing[index]?.id ?? postSlideId({ id: folderId }, index))));
  for (const [index, doc] of made.projects.entries()) {
    const id = ids[index]!;
    const before = studio.projects.find((project) => project.id === id);
    if (before) await keep(run, before);
    else run.undo.added.push(id);
    const next: DesignDoc = { ...doc, id, folderId, createdAt: before?.createdAt ?? doc.createdAt, updatedAt: Date.now() - index };
    await useStudio.getState().putDesign(next);
  }
  // Slides of this post past its new end go; other designs in the folder stay.
  const extra = existing.filter((design) => !ids.includes(design.id));
  const gone = extra.filter((design) => design.id.startsWith(`${folderId}-`) && /^\d+\s/.test(design.title));
  for (const design of gone) {
    run.undo.removed.push(design.id);
    await useStudio.getState().deleteProject(design.id);
  }
  const left = extra.length - gone.length;
  return [
    `Laid out ${made.projects.length} slides.`,
    gone.length ? `Removed ${gone.length} slide(s) past the new end.` : "",
    ...[...problems, ...made.problems, ...notes],
    left ? `${left} other design(s) of the project were left as they are.` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

async function carryOut(run: Run, call: ToolCall): Promise<{ result: string; line: string }> {
  const name = call.function.name as ToolName;
  const check = ARGUMENTS[name];
  if (!check) return { result: `Error: there is no tool “${call.function.name}”.`, line: "" };
  let args: unknown;
  try {
    args = JSON.parse(call.function.arguments || "{}");
  } catch {
    return { result: "Error: the arguments weren’t valid JSON. Try again.", line: "" };
  }
  const parsed = check.safeParse(args);
  if (!parsed.success) return { result: `Error: ${parsed.error.issues[0]?.path.join(".") || "arguments"} is missing or not valid.`, line: "" };
  const studio = useStudio.getState();
  try {
    switch (name) {
      case "rename_project": {
        if (run.scope.kind !== "folder") throw new ToolError("Only a project (folder) can be renamed here.");
        const { name: next } = parsed.data as { name: string };
        run.undo.folderName ??= scopeName(run.scope);
        studio.renameFolder(run.scope.id, next);
        return { result: "Done.", line: `Renamed the project to ${named(next)}` };
      }
      case "rename_design": {
        const { design_id, title } = parsed.data as { design_id: string; title: string };
        const design = own(run, design_id);
        await keep(run, design);
        await studio.renameProject(design.id, title);
        return { result: "Done.", line: `Renamed ${named(design.title)} to ${named(title)}` };
      }
      case "edit_text": {
        const { design_id, layer_id, text } = parsed.data as { design_id: string; layer_id: string; text: string };
        const design = own(run, design_id);
        const copy = structuredClone(design);
        const layer = textLayers(copy.layers).find((item) => item.id === layer_id);
        if (!layer) throw new ToolError(`There is no text layer “${layer_id}” in that design.`);
        if (layer.text === text) return { result: "That text was already so.", line: "" };
        await keep(run, design);
        layer.text = text;
        const { thumb: _thumb, ...doc } = copy;
        await studio.putDesign({ ...doc, updatedAt: Date.now() });
        return { result: "Done.", line: `Changed a text in ${named(design.title)}` };
      }
      case "write_post": {
        const { slides } = parsed.data as { slides: Record<string, unknown>[] };
        const result = await writePost(run, slides);
        return { result, line: `Laid out ${slides.length} slides` };
      }
    }
  } catch (error) {
    if (run.signal.aborted) throw error;
    return { result: `Error: ${error instanceof Error ? error.message : "it didn’t work"}`, line: "" };
  }
}

/* ---------- one request ---------- */

/** A name inside an English line, kept in its own direction (Persian titles would otherwise jumble the quotes). */
const named = (text: string) => `“\u2068${text}\u2069”`;

const say = (line: Line) => useAgent.setState((state) => ({ lines: [...state.lines, line] }));

async function ask(messages: Message[], passcode: string, signal: AbortSignal): Promise<{ message: Message & { role: "assistant" }; finish: string }> {
  let response: Response;
  try {
    response = await fetch(API, { method: "POST", headers: { "content-type": "application/json", "x-ducky-passcode": passcode }, body: JSON.stringify({ messages }), signal });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new Error(navigator.onLine ? "Couldn’t reach Ducky’s server. Try again." : "You’re offline. Connect to the internet and try again.");
  }
  const answer = (await response.json().catch(() => null)) as { message?: Message & { role: "assistant" }; finish?: string; error?: string } | null;
  if (response.status === 401) {
    savePasscode(null);
    useAgent.setState({ needsPasscode: true });
  }
  if (!response.ok || !answer?.message) throw new Error(answer?.error ?? "The assistant couldn’t answer. Try again.");
  // Only what the next turn needs goes back.
  const { content, tool_calls } = answer.message;
  return { message: { role: "assistant", content: content ?? "", tool_calls: tool_calls?.map(({ id, type, function: fn }) => ({ id, type, function: fn })) }, finish: answer.finish ?? "stop" };
}

export async function sendToAgent(text: string, passcodeTyped?: string) {
  const state = useAgent.getState();
  const scope = state.scope;
  const request = text.trim();
  if (!scope || !request || state.busy) return;
  if (passcodeTyped?.trim()) {
    savePasscode(passcodeTyped.trim());
    useAgent.setState({ needsPasscode: false });
  }
  const passcode = readPasscode();
  if (!passcode) {
    useAgent.setState({ needsPasscode: true });
    return;
  }
  if (useStudio.getState().doc) await useStudio.getState().flush();
  controller = new AbortController();
  const run: Run = { scope, undo: { folderName: null, before: designsIn(scope), changed: [], added: [], removed: [] }, kept: new Set(), pictures: 0, signal: controller.signal, passcode };
  say({ kind: "user", text: request });
  // Only the newest request carries the project as it is now; older ones keep just their words.
  const history = state.messages;
  let messages: Message[] = [...history, { role: "user", content: `${request}\n\n---\nThe ${scope.kind === "folder" ? "project" : "design"} now:\n${describe(scope)}` }];
  useAgent.setState({ busy: true });
  try {
    for (let step = 0; ; step += 1) {
      if (step >= MAX_STEPS) {
        say({ kind: "error", text: "The assistant stopped after too many steps. What it did so far is kept, and can be undone." });
        break;
      }
      const { message, finish } = await ask(messages, passcode, run.signal);
      messages = [...messages, message];
      if (!message.tool_calls?.length || finish !== "tool_calls") {
        if (message.content?.trim()) say({ kind: "assistant", text: message.content.trim() });
        break;
      }
      for (const call of message.tool_calls) {
        const { result, line } = await carryOut(run, call);
        if (line) say({ kind: "action", text: line });
        messages = [...messages, { role: "tool", tool_call_id: call.id, content: result }];
      }
    }
  } catch (error) {
    say({ kind: "error", text: run.signal.aborted ? "Stopped. What was done so far is kept, and can be undone." : error instanceof Error ? error.message : "Something went wrong." });
  } finally {
    // An unanswered tool call can't be sent again, so a broken turn is left out of the conversation.
    const last = messages.at(-1);
    const whole = !(last?.role === "assistant" && last.tool_calls?.length);
    const kept = whole ? messages : [...messages.slice(0, history.length + 1), { role: "assistant" as const, content: "(Stopped before finishing.)" }];
    const plain = kept.map((message, index) => (message.role === "user" && index === history.length ? { role: "user" as const, content: request } : message));
    const changedSomething = run.undo.changed.length + run.undo.added.length + run.undo.removed.length > 0 || run.undo.folderName !== null;
    useAgent.setState((current) => ({ busy: false, messages: plain, undo: changedSomething ? run.undo : current.undo }));
    controller = null;
  }
}

/** Puts back everything the last run changed. The assistant's copies stay in each design's Version history. */
export async function undoAgent() {
  const { undo, topic: scope, busy } = useAgent.getState();
  if (!undo || !scope || busy) return;
  const studio = useStudio.getState();
  await studio.keepVersions(undo.changed, "restore");
  for (const id of undo.changed) {
    const before = undo.before.find((design) => design.id === id);
    if (before) await useStudio.getState().putDesign({ ...before, updatedAt: Date.now() });
  }
  for (const id of undo.added) await useStudio.getState().deleteProject(id);
  for (const id of undo.removed) {
    const before = undo.before.find((design) => design.id === id);
    if (before) await useStudio.getState().putDesign(before);
  }
  if (undo.folderName !== null && scope.kind === "folder") useStudio.getState().renameFolder(scope.id, undo.folderName);
  useAgent.setState((state) => ({ undo: null, lines: [...state.lines, { kind: "action", text: "Undid the assistant’s last changes" }] }));
}
