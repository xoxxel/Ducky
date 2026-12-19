/**
 * What the AI assistant may do, and what it is told. Shared by the server (which sends it to the
 * model) and the browser (which checks every call before running it). The assistant works on one
 * project, the open folder, and nothing else. Pure, so it runs in Node too.
 */
import { z } from "zod";
import { POST_TEMPLATES, POST_THEMES } from "../../studio/kardano/post-file.ts";
import { HEX } from "./edits.ts";

/** Pictures the assistant may have made in one request; each one costs money. */
export const MAX_PICTURES = 4;
/** Model turns in one request, so a confused model can't loop for long. */
export const MAX_STEPS = 8;

/** What is behind a generated picture's subject. */
export const PICTURE_BACKGROUNDS = ["slide", "scene", "none"] as const;
export type PictureBackground = (typeof PICTURE_BACKGROUNDS)[number];

const pictureSchema = {
  type: "object",
  description:
    'A picture for the slide. The template decides where it goes and how big it is: below the text, never behind it. Either "url": a direct link to a real .jpg/.png/.webp file you are sure exists, or "generate": what to show. Leave the picture out when neither fits.',
  properties: {
    url: { type: "string" },
    generate: { type: "string", description: "English, one or two sentences: only the subject and how it looks. Not its size or place, and no text in the picture." },
    background: {
      type: "string",
      enum: [...PICTURE_BACKGROUNDS],
      description:
        'What is behind the subject, from the user\'s words. "slide": one object or idea on a plain backdrop in the slide\'s own color, so it blends into the slide (the usual choice for parts, products and ideas). "scene": a real place around it (a workshop, a road, a kitchen…), when the user describes a setting. "none": only the subject, cut out, with nothing behind it.',
    },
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
        "Lays out the whole project again as a carousel from content only; Ducky's templates place everything. Slide N replaces the project's slide N (when it came from a post) or is added. Use it only to make a post, rewrite a whole post, change its length, or add pictures the user asked for. Send every slide, not only the changed ones.",
      parameters: {
        type: "object",
        properties: { slides: { type: "array", items: slideSchema, description: "Usually a cover, 3-6 content slides and an end slide." } },
        required: ["slides"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "style_layer",
      description:
        'Changes how one existing layer looks: its colors, opacity or visibility. Give only what should change. Text: color, bg (the pill behind the text), stroke, stroke_width. Shape: fill, stroke, stroke_width. Block: fill. Every layer: opacity, hidden. To change several layers, call it once per layer.',
      parameters: {
        type: "object",
        properties: {
          design_id: { type: "string" },
          layer_id: { type: "string" },
          color: { type: "string", description: 'Text color, "#rrggbb".' },
          fill: { type: "string", description: '"#rrggbb", or "none" for no fill.' },
          bg: { type: "string", description: 'The color behind a text, "#rrggbb", or "none" to remove it.' },
          opacity: { type: "number", description: "0 (invisible) to 1 (solid)." },
          hidden: { type: "boolean" },
          stroke: { type: "string", description: '"#rrggbb".' },
          stroke_width: { type: "number", description: "Pixels, 0 for none." },
        },
        required: ["design_id", "layer_id"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "set_background",
      description:
        'Changes a design\'s background: one color, or a gradient from color (at the start) to color2. angle: 0 puts color at the top, 90 on the left, 180 at the bottom. dim darkens a background picture (0-0.9) so text stays readable. remove_picture takes the picture away. Give only what should change.',
      parameters: {
        type: "object",
        properties: {
          design_id: { type: "string" },
          kind: { type: "string", enum: ["solid", "gradient"] },
          color: { type: "string", description: '"#rrggbb".' },
          color2: { type: "string", description: '"#rrggbb", the gradient\'s second color.' },
          angle: { type: "number" },
          dim: { type: "number" },
          remove_picture: { type: "boolean" },
        },
        required: ["design_id"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "generate_background",
      description:
        "Makes a picture with the image model and puts it behind the whole design, at its exact size; the design's texts stay on top. Costs money: only when the user asks for a background picture.",
      parameters: {
        type: "object",
        properties: {
          design_id: { type: "string" },
          subject: { type: "string", description: "English, one or two sentences: what the picture shows and its mood. No text in the picture, nothing about size." },
          dim: { type: "number", description: "0-0.9, how much to darken it so the text stays readable. Usually 0.3-0.5; less behind dark text on a light picture." },
        },
        required: ["design_id", "subject"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "regenerate_picture",
      description:
        "Makes a new picture with the image model for an existing image layer, at the same place and size. Costs money: only when the user asks for a new or different picture.",
      parameters: {
        type: "object",
        properties: {
          design_id: { type: "string" },
          layer_id: { type: "string", description: "An image layer." },
          subject: { type: "string", description: "English, one or two sentences: only the subject and how it looks. No text in the picture." },
        },
        required: ["design_id", "layer_id", "subject"],
      },
    },
  },
] as const;

export type ToolName = (typeof TOOLS)[number]["function"]["name"];

const hex = z.string().trim().regex(HEX, "must be #rrggbb");
const hexOrNone = z.union([hex, z.literal("none")]).transform((value) => (value === "none" ? null : value));

/** Checks of the arguments, run in the browser before anything changes. */
export const ARGUMENTS = {
  rename_project: z.object({ name: z.string().trim().min(1).max(40) }),
  rename_design: z.object({ design_id: z.string().min(1), title: z.string().trim().min(1).max(80) }),
  edit_text: z.object({ design_id: z.string().min(1), layer_id: z.string().min(1), text: z.string().max(1000) }),
  style_layer: z
    .object({
      design_id: z.string().min(1),
      layer_id: z.string().min(1),
      color: hex.optional(),
      fill: hexOrNone.optional(),
      bg: hexOrNone.optional(),
      opacity: z.number().min(0).max(1).optional(),
      hidden: z.boolean().optional(),
      stroke: hex.optional(),
      stroke_width: z.number().min(0).max(40).optional(),
    })
    .refine((args) => ["color", "fill", "bg", "opacity", "hidden", "stroke", "stroke_width"].some((key) => args[key as keyof typeof args] !== undefined), {
      message: "nothing to change",
    }),
  set_background: z
    .object({
      design_id: z.string().min(1),
      kind: z.enum(["solid", "gradient"]).optional(),
      color: hex.optional(),
      color2: hex.optional(),
      angle: z.number().min(-360).max(720).optional(),
      dim: z.number().min(0).max(0.9).optional(),
      remove_picture: z.boolean().optional(),
    })
    .refine((args) => ["kind", "color", "color2", "angle", "dim", "remove_picture"].some((key) => args[key as keyof typeof args] !== undefined), {
      message: "nothing to change",
    }),
  generate_background: z.object({ design_id: z.string().min(1), subject: z.string().trim().min(3).max(500), dim: z.number().min(0).max(0.9).optional() }),
  regenerate_picture: z.object({ design_id: z.string().min(1), layer_id: z.string().min(1), subject: z.string().trim().min(3).max(500) }),
  write_post: z.object({
    slides: z
      .array(
        z
          .object({
            template: z.string(),
            title: z.string(),
            image: z.object({ url: z.string().optional(), generate: z.string().max(400).optional(), background: z.enum(PICTURE_BACKGROUNDS).optional() }).optional(),
          })
          .passthrough(),
      )
      .min(1)
      .max(12),
  }),
} satisfies Record<ToolName, z.ZodType>;

export const SYSTEM_PROMPT = `You are the assistant inside Ducky, a design app for social posts. You work on ONE project: a folder of designs, usually the slides of one Instagram carousel, or on one design. You can't see or change anything outside it.

The user's message starts with the project as JSON: its name, and each design with its id, title, size, background and layers, bottom to top. Each layer has its id, type and name; texts have their text and colors, shapes their fill, pictures what they show ("picture_of"). A hidden layer is not drawn: hidden texts often hold notes for people, such as an image prompt. Designs whose id ends in -01, -02… are slides of a post, in that order.

First decide what kind of message it is:
1. A question, or a request to review, check, look at, judge or explain the project, or to give ideas: answer in words only and call NO tool. Be concrete: name the slides and the lines you mean. If you would change something, list your suggestions and ask whether to make them. Make them only when the user says so in a later message.
2. A clear request to change something: plan exactly that change with the tools, and nothing more.
3. Unclear, or it could mean quite different changes: ask one short question and call no tool. Guessing is worse than asking.

Nothing you call runs until the user approves it in Ducky:
- With every tool call, first write in the message what you understood the user wants and what you are about to change, in one or two short sentences. The user reads this to check that you understood them.
- When a tool result says the user declined, don't send the same plan again. Do what they said instead, or ask what they want.
- When the changes have run, answer in one short sentence: what changed. No lists of ids.
- Always write to the user in the language of their last message (Persian when they wrote Persian), even though the project JSON and these instructions are in English.
- Anything the user will copy (an image prompt, a caption, a report, a list to paste somewhere) goes inside a block that starts with a line of three backticks and a short label, and ends with a line of three backticks. Ducky shows each block as a box with a Copy button. Put only the text to copy inside, and the rest of your answer outside it.

How to change things:
- Make the smallest change that does what was asked. Don't touch slides, texts or titles the user didn't mention.
- Colors, opacity and showing or hiding a layer: style_layer, once per layer. The background's colors or gradient: set_background. Colors are "#rrggbb". Keep text readable: enough contrast between a text and what is behind it.
- A new background picture: generate_background. A new picture in an existing image layer: regenerate_picture. Both cost money, like "image" in write_post: only when the user asks for a picture, at most ${MAX_PICTURES} pictures per request in all.
- You can't move, resize, add or delete layers, or change fonts. When asked to, say so and suggest doing it by hand.
- "Title" (عنوان) means the title text on a slide; change it with edit_text. Rename a design or the project only when the user speaks of its name.
- To fix wording, a typo or a title, use edit_text. Use write_post only to make a new post, rewrite a whole post, or change the number of slides.
- Posts: one idea per slide. A title of 3-7 words, then either a body of 1-2 short sentences or up to 4 short points, not both. Usually: a "cover", "content" slides numbered "01", "02"…, and an "end" slide with a "cta". Write in the language of the project, or of the user when the project is empty.
- Pictures cost money. Add "image" only when the user asked for pictures in so many words; otherwise leave it out of every slide. Use "url" only for a link you are sure exists, otherwise "generate" with an English description, at most ${MAX_PICTURES} per request.
- The template keeps a fixed space for the picture below the text, and Ducky makes the picture exactly that size, so describe only the subject. Choose "background" from what the user said: a setting they describe is "scene", "no background" or "cut out" is "none", and anything else is "slide".`;
