/**
 * The assistant in the browser. It works on one project (a folder) or one design: each turn goes
 * to the server, which asks the model; the model's tool calls are checked and carried out here, on
 * the user's own designs, but only after the user approves the plan. Every design is kept as a
 * version before its first change, and the last run can be undone as a whole.
 */
import { create } from "zustand";
import { cropPicture, readPasscode, requestPicture, savePasscode } from "@/features/ai-image/client";
import { describeDesign, type Tone, type Use } from "@/features/ai-image/context";
import { fetchImage } from "@/studio/fetch-image";
import { checkPost, postSlideId, type PostPicture } from "@/studio/kardano/post-file";
import { DEFAULT_THEME, THEMES, type Theme } from "@/studio/kardano/posts";
import { whenDecoded } from "@/studio/images";
import { measure } from "@/studio/render";
import { shrinkPicture, useStudio } from "@/studio/store";
import type { DesignDoc, Layer, ProjectRecord, TextLayer } from "@/studio/types";
import { applyBackground, applyStyle, describeDesigns, findLayer, styleProblems, type BackgroundArgs, type StyleArgs } from "./edits.ts";
import { ARGUMENTS, MAX_PICTURES, MAX_STEPS, type PictureBackground, type ToolName } from "./tools.ts";

const API = `${import.meta.env?.VITE_DUCKY_API_URL ?? ""}/api/ai/agent`;

export type Scope = { kind: "folder" | "design"; id: string };
export type Line = { kind: "user" | "assistant" | "action" | "error"; text: string };

type ToolCall = { id: string; type: "function"; function: { name: string; arguments: string } };
type Message =
  | { role: "user"; content: string }
  | { role: "assistant"; content?: string | null; tool_calls?: ToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };

/** One change the model asks for, as the user reads it before approving. */
export type PlanItem = { text: string; detail?: string };
/** Changes waiting for the user's OK. */
export type Pending = { items: PlanItem[]; pictures: number };
/** What the assistant is doing right now, shown as a quiet status line. `shape` is a picture's width over height. */
export type Activity = { kind: "thinking" | "working" | "picture"; text: string; since: number; shape?: number };
export type Decision = { kind: "apply" | "apply-without-pictures" | "cancel"; note?: string };

/** What the last run changed, to put back. */
type Undo = { folderName: string | null; before: ProjectRecord[]; changed: string[]; added: string[]; removed: string[] };

/** A saved conversation about one project or design. */
export type Chat = { id: string; topic: Scope; title: string; lines: Line[]; messages: Message[]; updatedAt: number };

type AgentState = {
  /** The conversation on screen; null until its first message. */
  chatId: string | null;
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
  /** The plan the user hasn't approved yet. */
  pending: Pending | null;
  activity: Activity | null;
};

export const useAgent = create<AgentState>(() => ({
  chatId: null,
  scope: null,
  topic: null,
  lines: [],
  messages: [],
  busy: false,
  needsPasscode: false,
  configured: true,
  undo: null,
  pending: null,
  activity: null,
}));

let controller: AbortController | null = null;
let decide: ((decision: Decision) => void) | null = null;

/** The user's answer to the plan on screen. */
export function answerPlan(decision: Decision) {
  const resolve = decide;
  decide = null;
  useAgent.setState({ pending: null });
  resolve?.(decision);
}

/** A message typed while a plan waits: the plan isn't applied, and the model hears why. */
export function replyToPlan(text: string) {
  const note = text.trim();
  if (!note || !useAgent.getState().pending) return;
  say({ kind: "user", text: note });
  answerPlan({ kind: "cancel", note });
}

function waitForDecision(pending: Pending, signal: AbortSignal): Promise<Decision> {
  return new Promise((resolve, reject) => {
    decide = resolve;
    useAgent.setState({ pending });
    signal.addEventListener("abort", () => reject(new DOMException("Stopped", "AbortError")), { once: true });
  });
}

/* ---------- saved conversations ---------- */

const CHATS_KEY = "ducky.ai.chats";
/** Kept in this browser only; the oldest go first. */
const MAX_CHATS = 30;
const MAX_SAVED_LINES = 120;
/** Earlier messages sent with a request; the server takes at most 60, and a request adds its own. */
const MAX_HISTORY = 30;

const sameScope = (one: Scope | null, two: Scope | null) => !!one && !!two && one.kind === two.kind && one.id === two.id;

export function readChats(): Chat[] {
  try {
    const raw = typeof localStorage === "undefined" ? null : localStorage.getItem(CHATS_KEY);
    const list = raw ? (JSON.parse(raw) as Chat[]) : [];
    return Array.isArray(list) ? list.filter((chat) => chat && typeof chat.id === "string" && Array.isArray(chat.messages)) : [];
  } catch {
    return [];
  }
}

function writeChats(list: Chat[]) {
  const sorted = [...list].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, MAX_CHATS);
  // Storage is small: when full, the oldest conversations give way.
  for (let keep = sorted.length; keep > 0; keep = Math.floor(keep / 2)) {
    try {
      localStorage.setItem(CHATS_KEY, JSON.stringify(sorted.slice(0, keep)));
      return;
    } catch {
      continue;
    }
  }
}

/** The conversations about one project or design, newest first. */
export const chatsAbout = (scope: Scope) => readChats().filter((chat) => sameScope(chat.topic, scope)).sort((a, b) => b.updatedAt - a.updatedAt);

/** Saves the conversation on screen, once it has something in it. */
function saveChat() {
  const { chatId, topic, lines, messages } = useAgent.getState();
  if (!topic || messages.length === 0) return;
  const id = chatId ?? crypto.randomUUID();
  const title = lines.find((line) => line.kind === "user")?.text.slice(0, 80) ?? "Conversation";
  const chat: Chat = { id, topic, title, lines: lines.slice(-MAX_SAVED_LINES), messages, updatedAt: Date.now() };
  writeChats([chat, ...readChats().filter((item) => item.id !== id)]);
  if (chatId !== id) useAgent.setState({ chatId: id });
}

function show(chat: Chat | null, topic: Scope) {
  controller?.abort();
  decide = null;
  useAgent.setState({ topic, chatId: chat?.id ?? null, lines: chat?.lines ?? [], messages: chat?.messages ?? [], busy: false, undo: null, pending: null, activity: null });
}

/** Starts a new conversation about the same project; the last one stays in the history. */
export function newChat() {
  const { topic, busy } = useAgent.getState();
  if (!topic || busy) return;
  saveChat();
  show(null, topic);
}

export function openChat(id: string) {
  const chat = readChats().find((item) => item.id === id);
  if (!chat || useAgent.getState().busy) return;
  saveChat();
  show(chat, chat.topic);
}

export function deleteChat(id: string) {
  writeChats(readChats().filter((chat) => chat.id !== id));
  const { chatId, topic } = useAgent.getState();
  if (chatId === id && topic) show(null, topic);
}

/** The earlier messages that go with a request: the latest ones, starting at a request of the user. */
function recent(messages: Message[]): Message[] {
  if (messages.length <= MAX_HISTORY) return messages;
  const tail = messages.slice(-MAX_HISTORY);
  const start = tail.findIndex((message) => message.role === "user");
  return start < 0 ? [] : tail.slice(start);
}

export function openAgent(scope: Scope) {
  const current = useAgent.getState().topic;
  // Another project shows its own latest conversation; the same one carries on.
  if (!sameScope(current, scope)) {
    saveChat();
    show(chatsAbout(scope)[0] ?? null, scope);
  }
  useAgent.setState({ scope, needsPasscode: !readPasscode() });
  void fetch(API)
    .then((response) => response.json() as Promise<{ configured?: boolean }>)
    .then((answer) => useAgent.setState({ configured: answer.configured !== false }))
    .catch(() => {});
}

/** What the assistant would work on from here: the design in the editor, else the open folder. */
export function scopeHere(): Scope | null {
  const { mode, doc, folderId } = useStudio.getState();
  if (mode === "edit" && doc) return { kind: "design", id: doc.id };
  if (folderId) return { kind: "folder", id: folderId };
  return useAgent.getState().topic;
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
  const designs = describeDesigns(designsIn(scope));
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

/** The whole picture is its subject: placed in the template's space, it fills it and goes no higher. */
const WHOLE: PostPicture["subject"] = [0, 0, 1, 1];

/** A setting around the subject, for "scene"; the other backgrounds use the image service's own styles. */
const SCENE_LOOK =
  'A realistic, natural photograph of "{subject}" in its real surroundings, as a professional photographer would take it: true proportions, real materials and natural light. The setting fills the whole frame, edge to edge; its colors sit well next to {primary}. {space}';

type SlideInput = Record<string, unknown> & { template: string; theme?: string; image?: { url?: string; generate?: string; background?: PictureBackground } };

/** `laid` is the slide as checkPost will pass it on, so its space for the picture is measured right. */
async function slidePicture(run: Run, slide: SlideInput, laid: Record<string, unknown>, number: number, notes: string[]): Promise<PostPicture | null> {
  const { url, generate, background = "slide" } = slide.image ?? {};
  if (url) {
    try {
      return { src: await shrinkPicture(await fetchImage(url)), subject: WHOLE };
    } catch {
      notes.push(`Slide ${number}: the picture link couldn’t be downloaded, so the slide has no picture.`);
    }
  }
  if (!generate?.trim()) return null;
  if (run.pictures >= MAX_PICTURES) {
    notes.push(`Slide ${number}: no picture was made; at most ${MAX_PICTURES} are made per request.`);
    return null;
  }
  const { pictureArea } = await import("@/studio/kardano/make");
  const area = await pictureArea({ ...laid, image: undefined } as never);
  if (!area || area.h < 120) {
    notes.push(`Slide ${number}: its template has no room for a picture, so none was made.`);
    return null;
  }
  run.pictures += 1;
  doing("picture", `Making the picture for slide ${number}`, area.w / area.h);
  const template = slide.template as keyof typeof DEFAULT_THEME;
  const theme = (slide.theme && slide.theme in THEMES ? slide.theme : (DEFAULT_THEME[template] ?? "orange")) as Theme;
  const colors = THEMES[theme];
  // Exactly the space the template keeps, so the picture neither grows behind the text nor leaves a gap.
  const wanted = { width: Math.round(area.w), height: Math.round(area.h) };
  const cutout = background === "none";
  try {
    const blob = await requestPicture(
      {
        skill: "auto",
        ...(background === "scene" && { look: SCENE_LOOK }),
        cutout,
        subject: generate.trim().slice(0, 500),
        context: {
          ...wanted,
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
    doing("working", `Fitting the picture into slide ${number}`);
    const { src } = await cropPicture(blob, wanted, cutout ? null : colors.base);
    return { src: await shrinkPicture(src), subject: WHOLE };
  } catch (error) {
    if (run.signal.aborted) throw error;
    notes.push(`Slide ${number}: the picture couldn’t be made (${error instanceof Error ? error.message : "error"}).`);
    return null;
  }
}

/** A background look: the picture is the backdrop, so the design's own texts stay readable on it. */
const BACKDROP_LOOK =
  'A realistic, high-end photograph of "{subject}" that fills the whole frame edge to edge, made as the background of a social media design: one calm, uncluttered scene with soft detail and gentle light, its colors in harmony with {primary}. {space}';

/** Makes a picture for the whole design (`layerId` null) or for one image layer, and puts it in place. */
async function designPicture(run: Run, designId: string, layerId: string | null, subject: string, dim?: number): Promise<string> {
  if (run.pictures >= MAX_PICTURES) throw new ToolError(`No picture was made; at most ${MAX_PICTURES} are made per request.`);
  const design = own(run, designId);
  const target = layerId ? ({ kind: "layer", id: layerId } as const) : ({ kind: "canvas" } as const);
  const layer = layerId ? findLayer(design, layerId) : null;
  if (layerId && layer?.type !== "image") throw new ToolError(`There is no image layer “${layerId}” in that design.`);
  // A layer without a height takes its picture's shape, so the picture must be loaded to measure it.
  if (layer?.type === "image" && !layer.height && layer.src) await whenDecoded(layer.src);
  const context = describeDesign(design, measure, target, null);
  const cutout = !!(layer?.type === "image" && layer.ai?.cutout);
  run.pictures += 1;
  doing("picture", layerId ? `Making a new picture for ${named(design.title)}` : `Making the background of ${named(design.title)}`, context.width / context.height);
  const blob = await requestPicture(
    { skill: "auto", ...(!layerId && { look: BACKDROP_LOOK }), cutout, subject: subject.slice(0, 500), context: layerId ? context : { ...context, freeArea: { x: 0, y: 0, w: 1, h: 1 } } },
    run.passcode,
    run.signal,
  );
  doing("working", "Putting the picture in place");
  const { src } = await cropPicture(blob, { width: context.width, height: context.height }, cutout ? null : context.mainColor);
  const picture = await shrinkPicture(src);
  // Read again: the design may have changed while the picture was made.
  const copy = structuredClone(own(run, designId));
  await keep(run, copy);
  if (layerId) {
    const slot = findLayer(copy, layerId);
    if (slot?.type !== "image") throw new ToolError("That image layer is gone.");
    slot.src = picture;
    // The same size as before, now fixed: the new picture was cut to it.
    slot.height = context.height;
    delete slot.svgColors;
    delete slot.tint;
    delete slot.icon;
    slot.ai = { ...(slot.ai ?? { skill: "auto" }), subject };
  } else {
    copy.background = { ...copy.background, image: picture, dim: dim ?? (copy.background.image ? copy.background.dim : 0.35) };
  }
  const { thumb: _thumb, ...doc } = copy;
  await useStudio.getState().putDesign({ ...doc, updatedAt: Date.now() });
  return layerId ? `Made a new picture for ${named(design.title)}` : `Made a background picture for ${named(design.title)}`;
}

/** Where a post of `count` slides goes in the project: slide N takes the place of slide N. */
function postIds(scope: Scope, count: number) {
  const folderId = scope.id;
  const existing = designsIn(scope);
  const ids = Array.from({ length: count }, (_, index) => (folderId.startsWith("post-") ? postSlideId({ id: folderId }, index) : (existing[index]?.id ?? postSlideId({ id: folderId }, index))));
  const extra = existing.filter((design) => !ids.includes(design.id));
  // Slides of this post past its new end go; other designs in the folder stay.
  const gone = extra.filter((design) => design.id.startsWith(`${folderId}-`) && /^\d+\s/.test(design.title));
  return { ids, existing, extra, gone };
}

async function writePost(run: Run, slides: Record<string, unknown>[]): Promise<string> {
  if (run.scope.kind !== "folder") throw new ToolError("write_post only works on a whole project, not on one design.");
  const studio = useStudio.getState();
  const folderId = run.scope.id;
  const notes: string[] = [];
  const raw = slides.map((slide) => ({ ...slide })) as SlideInput[];
  const preview = checkPost({ title: scopeName(run.scope), slides: raw.map(({ image: _image, ...rest }) => rest) }, scopeName(run.scope)).post.slides;
  for (const [index, slide] of raw.entries()) {
    const laid = preview.length === raw.length ? (preview[index] as unknown as Record<string, unknown>) : slide;
    const picture = await slidePicture(run, slide, laid, index + 1, notes);
    if (picture) slide.image = picture as never;
    else delete slide.image;
    if (Array.isArray(slide.sides)) for (const side of slide.sides as Record<string, unknown>[]) delete side.image;
  }
  doing("working", `Laying out ${raw.length} slides`);
  const { post, problems } = checkPost({ title: scopeName(run.scope), slides: raw }, scopeName(run.scope));
  const { makePost } = await import("@/studio/kardano/make");
  const made = await makePost({ ...post, id: folderId });
  // Slide N takes the place of the project's slide N, so it is updated rather than copied.
  const { ids, extra, gone } = postIds(run.scope, made.projects.length);
  for (const [index, doc] of made.projects.entries()) {
    const id = ids[index]!;
    const before = studio.projects.find((project) => project.id === id);
    if (before) await keep(run, before);
    else run.undo.added.push(id);
    const next: DesignDoc = { ...doc, id, folderId, createdAt: before?.createdAt ?? doc.createdAt, updatedAt: Date.now() - index };
    await useStudio.getState().putDesign(next);
  }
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

type Checked = { call: ToolCall; name: ToolName; args: Record<string, unknown> } | { call: ToolCall; error: string };

const clip = (text: string, length = 90) => (text.length > length ? `${text.slice(0, length - 1)}…` : text);

/** Checks one call before the user sees it: the tool, its arguments and that its ids are in the project. */
function check(scope: Scope, call: ToolCall): Checked {
  const name = call.function.name as ToolName;
  const schema = ARGUMENTS[name];
  if (!schema) return { call, error: `Error: there is no tool “${call.function.name}”.` };
  let raw: unknown;
  try {
    raw = JSON.parse(call.function.arguments || "{}");
  } catch {
    return { call, error: "Error: the arguments weren’t valid JSON. Try again." };
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) return { call, error: `Error: ${parsed.error.issues[0]?.path.join(".") || "arguments"} is missing or not valid.` };
  const args = parsed.data as Record<string, unknown>;
  const where = scope.kind === "folder" ? "project" : "conversation";
  if ((name === "rename_project" || name === "write_post") && scope.kind !== "folder") return { call, error: `Error: ${name} only works on a whole project, not on one design.` };
  if (typeof args.design_id === "string") {
    const design = designsIn(scope).find((item) => item.id === args.design_id);
    if (!design) return { call, error: `Error: there is no design “${String(args.design_id)}” in this ${where}. Use the ids from the project JSON.` };
    if (name === "edit_text" && !textLayers(design.layers).some((layer) => layer.id === args.layer_id)) return { call, error: `Error: there is no text layer “${String(args.layer_id)}” in that design.` };
    if (name === "style_layer" || name === "regenerate_picture") {
      const layer = findLayer(design, String(args.layer_id));
      if (!layer) return { call, error: `Error: there is no layer “${String(args.layer_id)}” in that design.` };
      if (name === "regenerate_picture" && layer.type !== "image") return { call, error: `Error: “${String(args.layer_id)}” is not an image layer.` };
      const problems = name === "style_layer" ? styleProblems(layer, args as StyleArgs) : [];
      if (problems.length) return { call, error: `Error: ${problems.join("; ")}.` };
    }
  }
  return { call, name, args };
}

const generated = (slides: { image?: { url?: string; generate?: string } }[]) => slides.filter((slide) => slide.image?.generate?.trim()).length;

const WORKING: Record<ToolName, string> = {
  rename_project: "Renaming the project",
  rename_design: "Renaming a design",
  edit_text: "Changing the text",
  write_post: "Writing the slides",
  style_layer: "Changing colors",
  set_background: "Changing the background",
  generate_background: "Making a background picture",
  regenerate_picture: "Making a new picture",
};

/** Tools that make a picture with each call. */
const PICTURE_TOOLS = new Set<ToolName>(["generate_background", "regenerate_picture"]);

/** A style change in words, for the plan. */
function styleWords(args: Record<string, unknown>): string {
  const words: Record<string, (value: unknown) => string> = {
    color: (value) => `text color ${value}`,
    fill: (value) => (value === null ? "no fill" : `fill ${value}`),
    bg: (value) => (value === null ? "no color behind the text" : `color behind the text ${value}`),
    opacity: (value) => `opacity ${Math.round(Number(value) * 100)}%`,
    hidden: (value) => (value ? "hidden" : "shown"),
    stroke: (value) => `outline ${value}`,
    stroke_width: (value) => `outline ${value}px`,
    kind: (value) => (value === "gradient" ? "gradient" : "one color"),
    color2: (value) => `second color ${value}`,
    angle: (value) => `angle ${value}°`,
    dim: (value) => `darkened ${Math.round(Number(value) * 100)}%`,
    remove_picture: (value) => (value ? "picture removed" : ""),
  };
  return Object.entries(args)
    .filter(([key, value]) => value !== undefined && words[key])
    .map(([key, value]) => (key === "color" && args.kind !== undefined ? `color ${value}` : words[key]!(value)))
    .filter(Boolean)
    .join(", ");
}

const PICTURE_LABEL: Record<PictureBackground, string> = { slide: "Picture on the slide’s color", scene: "Picture in a setting", none: "Cut-out picture" };

/** The plan in words, for the user to approve. */
function describePlan(scope: Scope, calls: Checked[]): Pending {
  const items: PlanItem[] = [];
  let pictures = 0;
  for (const checked of calls) {
    if ("error" in checked) continue;
    const { name, args } = checked;
    const design = designsIn(scope).find((item) => item.id === args.design_id);
    switch (name) {
      case "rename_project":
        items.push({ text: `Rename the project to ${named(String(args.name))}` });
        break;
      case "rename_design":
        items.push({ text: `Rename ${named(design?.title ?? "")} to ${named(String(args.title))}` });
        break;
      case "edit_text": {
        const layer = design ? textLayers(design.layers).find((item) => item.id === args.layer_id) : undefined;
        items.push({ text: `Change a text in ${named(design?.title ?? "")}`, detail: `${clip(layer?.text ?? "")}\n→ ${clip(String(args.text))}` });
        break;
      }
      case "style_layer": {
        const layer = design ? findLayer(design, String(args.layer_id)) : null;
        items.push({ text: `Restyle ${named(layer?.name ?? String(args.layer_id))} in ${named(design?.title ?? "")}`, detail: styleWords(args) });
        break;
      }
      case "set_background":
        items.push({ text: `Change the background of ${named(design?.title ?? "")}`, detail: styleWords(args) });
        break;
      case "generate_background":
        items.push({ text: `Make a background picture for ${named(design?.title ?? "")}`, detail: clip(String(args.subject), 160) });
        pictures += 1;
        break;
      case "regenerate_picture": {
        const layer = design ? findLayer(design, String(args.layer_id)) : null;
        items.push({ text: `Make a new picture for ${named(layer?.name ?? String(args.layer_id))} in ${named(design?.title ?? "")}`, detail: clip(String(args.subject), 160) });
        pictures += 1;
        break;
      }
      case "write_post": {
        const slides = args.slides as { title: string; image?: { url?: string; generate?: string; background?: PictureBackground } }[];
        const { ids, existing, gone } = postIds(scope, slides.length);
        const replaced = ids.filter((id) => existing.some((item) => item.id === id)).length;
        const parts = [replaced ? `replaces ${replaced} slide${replaced === 1 ? "" : "s"}` : "", ids.length > replaced ? `adds ${ids.length - replaced}` : "", gone.length ? `removes ${gone.length}` : ""].filter(Boolean);
        items.push({
          text: `Lay out the project again as ${slides.length} slides${parts.length ? ` (${parts.join(", ")})` : ""}`,
          detail: slides.map((slide, index) => `${index + 1}. ${clip(slide.title, 60)}${slide.image?.generate?.trim() ? `\n    ${PICTURE_LABEL[slide.image.background ?? "slide"]}: ${clip(slide.image.generate.trim(), 70)}` : ""}`).join("\n"),
        });
        pictures += generated(slides);
        break;
      }
    }
  }
  return { items, pictures: Math.min(pictures, MAX_PICTURES) };
}

function withoutPictures(args: Record<string, unknown>): Record<string, unknown> {
  if (!Array.isArray(args.slides)) return args;
  return { ...args, slides: (args.slides as Record<string, unknown>[]).map((slide) => ({ ...slide, image: (slide.image as { url?: string } | undefined)?.url ? { url: (slide.image as { url: string }).url } : undefined })) };
}

async function carryOut(run: Run, name: ToolName, args: Record<string, unknown>): Promise<{ result: string; line: string }> {
  const studio = useStudio.getState();
  try {
    switch (name) {
      case "rename_project": {
        if (run.scope.kind !== "folder") throw new ToolError("Only a project (folder) can be renamed here.");
        const next = String(args.name);
        run.undo.folderName ??= scopeName(run.scope);
        studio.renameFolder(run.scope.id, next);
        return { result: "Done.", line: `Renamed the project to ${named(next)}` };
      }
      case "rename_design": {
        const design = own(run, String(args.design_id));
        const title = String(args.title);
        await keep(run, design);
        await studio.renameProject(design.id, title);
        return { result: "Done.", line: `Renamed ${named(design.title)} to ${named(title)}` };
      }
      case "edit_text": {
        const design = own(run, String(args.design_id));
        const text = String(args.text);
        const copy = structuredClone(design);
        const layer = textLayers(copy.layers).find((item) => item.id === args.layer_id);
        if (!layer) throw new ToolError(`There is no text layer “${String(args.layer_id)}” in that design.`);
        if (layer.text === text) return { result: "That text was already so.", line: "" };
        await keep(run, design);
        layer.text = text;
        const { thumb: _thumb, ...doc } = copy;
        await studio.putDesign({ ...doc, updatedAt: Date.now() });
        return { result: "Done.", line: `Changed a text in ${named(design.title)}` };
      }
      case "write_post": {
        const slides = args.slides as Record<string, unknown>[];
        const result = await writePost(run, slides);
        return { result, line: `Laid out ${slides.length} slides` };
      }
      case "style_layer": {
        const design = own(run, String(args.design_id));
        const copy = structuredClone(design);
        const layer = findLayer(copy, String(args.layer_id));
        if (!layer) throw new ToolError(`There is no layer “${String(args.layer_id)}” in that design.`);
        const { design_id: _design, layer_id: _layer, ...style } = args;
        const changed = applyStyle(layer, style as StyleArgs);
        if (!changed.length) return { result: "It already looked so; nothing changed.", line: "" };
        await keep(run, design);
        const { thumb: _thumb, ...doc } = copy;
        await studio.putDesign({ ...doc, updatedAt: Date.now() });
        return { result: `Done: ${changed.join(", ")}.`, line: `Restyled ${named(layer.name)} in ${named(design.title)}` };
      }
      case "set_background": {
        const design = own(run, String(args.design_id));
        const copy = structuredClone(design);
        const { design_id: _design, ...change } = args;
        const changed = applyBackground(copy, change as BackgroundArgs);
        if (!changed.length) return { result: "The background already looked so; nothing changed.", line: "" };
        await keep(run, design);
        const { thumb: _thumb, ...doc } = copy;
        await studio.putDesign({ ...doc, updatedAt: Date.now() });
        return { result: `Done: ${changed.join(", ")}.`, line: `Changed the background of ${named(design.title)}` };
      }
      case "generate_background": {
        const line = await designPicture(run, String(args.design_id), null, String(args.subject), args.dim as number | undefined);
        return { result: "Done.", line };
      }
      case "regenerate_picture": {
        const line = await designPicture(run, String(args.design_id), String(args.layer_id), String(args.subject));
        return { result: "Done.", line };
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

const doing = (kind: Activity["kind"], text: string, shape?: number) => useAgent.setState({ activity: { kind, text, since: Date.now(), shape } });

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
  const history = recent(state.messages);
  let messages: Message[] = [...history, { role: "user", content: `The ${scope.kind === "folder" ? "project" : "design"} now:\n${describe(scope)}\n\n---\nThe user's message:\n${request}` }];
  useAgent.setState({ busy: true });
  try {
    for (let step = 0; ; step += 1) {
      if (step >= MAX_STEPS) {
        say({ kind: "error", text: "The assistant stopped after too many steps. What it did so far is kept, and can be undone." });
        break;
      }
      doing("thinking", step === 0 ? "Thinking" : "Checking the result");
      const { message, finish } = await ask(messages, passcode, run.signal);
      useAgent.setState({ activity: null });
      messages = [...messages, message];
      // With tool calls this is what the model understood, for the user to check before approving.
      if (message.content?.trim()) say({ kind: "assistant", text: message.content.trim() });
      if (!message.tool_calls?.length || finish !== "tool_calls") break;
      const calls = message.tool_calls.map((call) => check(scope, call));
      const plan = describePlan(scope, calls);
      // Nothing changes until the user says so; calls that failed the checks go back as errors.
      const decision: Decision = plan.items.length ? await waitForDecision(plan, run.signal) : { kind: "apply" };
      if (decision.kind === "cancel") {
        const declined = decision.note
          ? `Not done: the user didn't approve this plan. They said: “${decision.note}”. Follow that; if it is a change, plan it again.`
          : "Not done: the user cancelled this plan. Nothing was changed.";
        messages = [...messages, ...calls.map((checked) => ({ role: "tool" as const, tool_call_id: checked.call.id, content: "error" in checked ? checked.error : declined }))];
        if (decision.note) continue;
        say({ kind: "action", text: "Cancelled. Nothing was changed." });
        break;
      }
      for (const checked of calls) {
        if ("error" in checked) {
          messages = [...messages, { role: "tool", tool_call_id: checked.call.id, content: checked.error }];
          continue;
        }
        if (decision.kind === "apply-without-pictures" && PICTURE_TOOLS.has(checked.name)) {
          messages = [...messages, { role: "tool", tool_call_id: checked.call.id, content: "Not done: the user chose to apply the plan without pictures, so no picture was made." }];
          continue;
        }
        const strip = decision.kind === "apply-without-pictures" && Array.isArray(checked.args.slides) && generated(checked.args.slides as { image?: { generate?: string } }[]) > 0;
        doing("working", WORKING[checked.name]);
        const { result, line } = await carryOut(run, checked.name, strip ? withoutPictures(checked.args) : checked.args);
        if (line) say({ kind: "action", text: line });
        const note = strip ? "The user chose to apply this without pictures, so as they wanted no picture was made and no slide has a new picture. " : "";
        messages = [...messages, { role: "tool", tool_call_id: checked.call.id, content: note + result }];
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
    decide = null;
    useAgent.setState((current) => ({ busy: false, pending: null, activity: null, messages: plain, undo: changedSomething ? run.undo : current.undo }));
    controller = null;
    saveChat();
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
