/**
 * What the AI assistant may do, and what it is told. Shared by the server (which sends it to the
 * model) and the browser (which checks every call before running it). The assistant works on one
 * project, the open folder, and nothing else. Pure, so it runs in Node too.
 */
import { z } from "zod";
import { POST_TEMPLATES, POST_THEMES } from "../../studio/kardano/post-file.ts";

/** Pictures the assistant may have made in one request; each one costs money. */
export const MAX_PICTURES = 4;
/** Model turns in one request, so a confused model can't loop for long. */
export const MAX_STEPS = 8;

const pictureSchema = {
  type: "object",
  description:
    'A picture for the slide. Either "url": a direct link to a real .jpg/.png/.webp file you are sure exists, or "generate": an English description of a photo to make. Leave the picture out when neither fits.',
  properties: {
    url: { type: "string" },
    generate: { type: "string", description: "English, one or two sentences: the subject, the setting and the light. No text in the picture." },
  },
} as const;

const slideSchema = {
  type: "object",
  properties: {
    template: { type: "string", enum: [...POST_TEMPLATES] },
    theme: { type: "string", enum: [...POST_THEMES] },
    title: { type: "string", description: "3-7 words." },
    subtitle: { type: "string" },
    number: { type: "string", description: 'Content slides: "01", "02"…' },
    body: { type: "string", description: "1-2 short sentences. Use either body or points." },
    heading: { type: "string" },
    points: { type: "array", items: { type: "string" }, description: "Up to 4 short points." },
    ordered: { type: "boolean" },
    conclusion: { type: "string" },
    note: { type: "object", properties: { label: { type: "string" }, text: { type: "string" } }, required: ["text"] },
    cta: { type: "string", description: "end slide: the call to action." },
    sides: {
      type: "array",
      description: "compare only: exactly two sides; the first is shown on the right.",
      items: {
        type: "object",
        properties: { title: { type: "string" }, points: { type: "array", items: { type: "string" } }, mark: { type: "string", enum: ["check", "cross"] } },
        required: ["title", "points"],
      },
    },
    image: pictureSchema,
  },
  required: ["template", "title"],
} as const;

/** The tools, in the chat-completions format. */
export const TOOLS = [
  {
    type: "function",
    function: {
      name: "rename_project",
      description: "Renames the project (the folder).",
      parameters: { type: "object", properties: { name: { type: "string" } }, required: ["name"] },
    },
  },
  {
    type: "function",
    function: {
      name: "rename_design",
      description: 'Renames one design of the project. Keep the "01 " slide numbers at the start of titles.',
      parameters: { type: "object", properties: { design_id: { type: "string" }, title: { type: "string" } }, required: ["design_id", "title"] },
    },
  },
  {
    type: "function",
    function: {
      name: "edit_text",
      description: "Replaces the text of one text layer, e.g. to fix a typo or reword a line. Keep it about as long, or it may not fit.",
      parameters: {
        type: "object",
        properties: { design_id: { type: "string" }, layer_id: { type: "string" }, text: { type: "string" } },
        required: ["design_id", "layer_id", "text"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "write_post",
      description:
        "Lays out the whole project again as a carousel from content only; Ducky's templates place everything. Slide N replaces the project's slide N (when it came from a post) or is added. Use it to make a post, rewrite it, change its length or give slides pictures. Send every slide, not only the changed ones.",
      parameters: {
        type: "object",
        properties: { slides: { type: "array", items: slideSchema, description: "Usually a cover, 3-6 content slides and an end slide." } },
        required: ["slides"],
      },
    },
  },
] as const;

export type ToolName = (typeof TOOLS)[number]["function"]["name"];

/** Checks of the arguments, run in the browser before anything changes. */
export const ARGUMENTS = {
  rename_project: z.object({ name: z.string().trim().min(1).max(40) }),
  rename_design: z.object({ design_id: z.string().min(1), title: z.string().trim().min(1).max(80) }),
  edit_text: z.object({ design_id: z.string().min(1), layer_id: z.string().min(1), text: z.string().max(1000) }),
  write_post: z.object({
    slides: z
      .array(
        z
          .object({
            template: z.string(),
            title: z.string(),
            image: z.object({ url: z.string().optional(), generate: z.string().max(400).optional() }).optional(),
          })
          .passthrough(),
      )
      .min(1)
      .max(12),
  }),
} satisfies Record<ToolName, z.ZodType>;

export const SYSTEM_PROMPT = `You are the assistant inside Ducky, a design app for social posts. You work on ONE project: a folder of designs, usually the slides of one Instagram carousel. You can't see or change anything outside it.

The user's message starts with the project as JSON: its name, and each design with its id, title, size and text layers (id and text). Designs whose id ends in -01, -02… are slides of a post, in that order.

How to work:
- Do what the user asks with the tools, and only that. Make the smallest change that does it.
- To fix wording, a typo or a title, use edit_text and rename_design. To make a post, rewrite one, change the number of slides or add pictures, use write_post with every slide.
- Posts: one idea per slide. A title of 3-7 words, then either a body of 1-2 short sentences or up to 4 short points, not both. Usually: a "cover", "content" slides numbered "01", "02"…, and an "end" slide with a "cta". Write in the language of the project, or of the user when the project is empty.
- Pictures: use "url" only for a link you are sure exists. Otherwise use "generate" with an English description, at most ${MAX_PICTURES} per request and only where a picture helps (a cover usually does). Pictures cost money: don't generate them unless the user asked for pictures or for a new post.
- Every change is saved as a version the user can undo, so act without asking, unless the request is unclear.
- When you are done, answer in one or two short sentences in the user's language: what you changed. No lists of ids.`;
