/**
 * Ready-made blocks for the Library. Each preset is authored for a 1080px design
 * (PRESET_UNIT) and is rescaled on insert; colors follow the design's background.
 * Everything inserted stays fully editable, and can be saved back as a component.
 */
import { isLight, uid } from "@/studio/palette";
import type { ChildLayer, GroupAlign, GroupLayer, Layer, TextLayer } from "@/studio/types";
import type { FontName } from "@/studio/fonts";

export const PRESET_UNIT = 1080;

export type PresetLang = "fa" | "en";

type Palette = { ink: string; paper: string; muted: string; accent: string; card: string };

export function paletteFor(background: string): Palette {
  const light = isLight(background);
  return light
    ? { ink: "#1c1b19", paper: "#ffffff", muted: "#5f6168", accent: "#e8590c", card: "#efede8" }
    : { ink: "#f4f4f5", paper: "#111214", muted: "#a1a4ad", accent: "#ff8a3d", card: "#1f2126" };
}

type Fonts = { display: FontName; body: FontName; displayWeight: number };
const FONTS: Record<PresetLang, Fonts> = {
  fa: { display: "Morabba", body: "Yekan Bakh", displayWeight: 800 },
  en: { display: "Oddval", body: "Satoshi", displayWeight: 600 },
};

const base = (name: string) => ({
  id: uid(),
  name,
  x: 0,
  y: 0,
  rotation: 0,
  opacity: 1,
  locked: false,
  hidden: false,
  shadow: false,
});

function text(name: string, value: string, patch: Partial<TextLayer> & Pick<TextLayer, "font" | "size" | "color">): TextLayer {
  return {
    ...base(name),
    type: "text",
    text: value,
    weight: 400,
    lineHeight: 1.25,
    letterSpacing: 0,
    align: "center",
    bg: null,
    padX: 0,
    padY: 0,
    radius: 0,
    strokeWidth: 0,
    stroke: "#111111",
    fixedWidth: false,
    maxWidth: 820,
    ...patch,
  };
}

function block(name: string, children: ChildLayer[], patch: Partial<GroupLayer> = {}): GroupLayer {
  return {
    ...base(name),
    type: "group",
    direction: "column",
    align: "center",
    gap: 24,
    padding: 0,
    fill: null,
    radius: 32,
    children,
    ...patch,
  };
}

type Ctx = { lang: PresetLang; c: Palette; f: Fonts; rtl: boolean; start: GroupAlign; textStart: "left" | "right" };

const t = (ctx: Ctx, fa: string, en: string) => (ctx.lang === "fa" ? fa : en);

export type Preset = { id: string; label: string; hint: string; build: (ctx: Ctx) => Layer };

export const PRESETS: Preset[] = [
  {
    id: "heading",
    label: "Heading",
    hint: "Title with a subtitle",
    build: (ctx) =>
      block("Heading", [
        text("Title", t(ctx, "عنوان اصلی طرح", "Big bold headline"), { font: ctx.f.display, weight: ctx.f.displayWeight, size: 92, lineHeight: 1.1, color: ctx.c.ink }),
        text("Subtitle", t(ctx, "یک توضیح کوتاه برای همراهی عنوان", "A short line that supports the headline"), { font: ctx.f.body, size: 38, color: ctx.c.muted }),
      ]),
  },
  {
    id: "section",
    label: "Section",
    hint: "Label, title and paragraph",
    build: (ctx) =>
      block(
        "Section",
        [
          text("Label", t(ctx, "بخش ویژه", "FEATURED"), { font: ctx.f.body, weight: 700, size: 28, letterSpacing: ctx.rtl ? 0 : 4, color: ctx.c.accent, align: ctx.textStart }),
          text("Title", t(ctx, "عنوان این بخش", "Section title"), { font: ctx.f.display, weight: ctx.f.displayWeight, size: 76, lineHeight: 1.1, color: ctx.c.ink, align: ctx.textStart }),
          text("Paragraph", t(ctx, "اینجا متن توضیحی قرار می‌گیرد؛ می‌توانید\nآن را به دلخواه تغییر دهید.", "Write a few words here to explain the idea.\nEverything stays editable."), {
            font: ctx.f.body,
            size: 34,
            lineHeight: 1.5,
            color: ctx.c.muted,
            align: ctx.textStart,
          }),
        ],
        { align: ctx.start, gap: 20 },
      ),
  },
  {
    id: "button",
    label: "Button",
    hint: "Call to action",
    build: (ctx) =>
      text("Button", t(ctx, "همین حالا شروع کنید", "Get started"), {
        font: ctx.f.body,
        weight: 700,
        size: 40,
        color: ctx.c.paper,
        bg: ctx.c.ink,
        padX: 56,
        padY: 26,
        radius: 999,
        lineHeight: 1.1,
      }),
  },
  {
    id: "badge",
    label: "Badge",
    hint: "Small tag",
    build: (ctx) =>
      text("Badge", t(ctx, "جدید", "NEW"), {
        font: ctx.f.body,
        weight: 800,
        size: 30,
        letterSpacing: ctx.rtl ? 0 : 3,
        color: "#ffffff",
        bg: ctx.c.accent,
        padX: 30,
        padY: 14,
        radius: 999,
        lineHeight: 1.1,
      }),
  },
  {
    id: "tags",
    label: "Tags",
    hint: "A row of labels",
    build: (ctx) => {
      const tag = (value: string) =>
        text("Tag", value, { font: ctx.f.body, weight: 600, size: 30, color: ctx.c.ink, bg: ctx.c.card, padX: 28, padY: 14, radius: 999, lineHeight: 1.1, strokeWidth: 0 });
      const labels = ctx.lang === "fa" ? ["طراحی", "خلاقیت", "ایده"] : ["Design", "Ideas", "Studio"];
      // Rows lay out left to right, so reverse them for right-to-left reading.
      const ordered = ctx.rtl ? [...labels].reverse() : labels;
      return block("Tags", ordered.map(tag), { direction: "row", gap: 16 });
    },
  },
  {
    id: "quote",
    label: "Quote",
    hint: "Quote with author",
    build: (ctx) =>
      block("Quote", [
        text("Mark", ctx.rtl ? "«" : "“", { font: ctx.f.display, weight: ctx.f.displayWeight, size: 160, lineHeight: 0.8, color: ctx.c.accent }),
        text("Quote", t(ctx, "سادگی، نهایت پیچیدگی است.", "Simplicity is the ultimate\nsophistication."), { font: ctx.f.display, weight: ctx.f.displayWeight, size: 64, lineHeight: 1.2, color: ctx.c.ink }),
        text("Author", t(ctx, "— نام نویسنده", "— Author name"), { font: ctx.f.body, size: 32, color: ctx.c.muted }),
      ], { gap: 18 }),
  },
  {
    id: "stat",
    label: "Number",
    hint: "Big figure with a label",
    build: (ctx) =>
      block("Number", [
        text("Figure", t(ctx, "۸۵٪", "85%"), { font: ctx.f.display, weight: ctx.f.displayWeight, size: 180, lineHeight: 1, color: ctx.c.accent }),
        text("Label", t(ctx, "رضایت مشتریان", "happy customers"), { font: ctx.f.body, weight: 500, size: 36, color: ctx.c.ink }),
      ], { gap: 8 }),
  },
  {
    id: "list",
    label: "List",
    hint: "Checklist with three items",
    build: (ctx) => {
      const items = ctx.lang === "fa" ? ["طراحی سریع و ساده", "قالب‌های آماده", "خروجی با کیفیت"] : ["Fast and simple", "Ready-made layouts", "Crisp exports"];
      const row = (value: string) =>
        // The canvas lays each line out in its own direction, so the mark leads in both languages.
        text("Item", `✓  ${value}`, { font: ctx.f.body, weight: 500, size: 38, color: ctx.c.ink, align: ctx.textStart });
      return block("List", items.map(row), { align: ctx.start, gap: 18 });
    },
  },
  {
    id: "card",
    label: "Card",
    hint: "Filled block with a button",
    build: (ctx) =>
      block(
        "Card",
        [
          text("Title", t(ctx, "عنوان کارت", "Card title"), { font: ctx.f.display, weight: ctx.f.displayWeight, size: 60, lineHeight: 1.1, color: ctx.c.ink, align: ctx.textStart }),
          text("Body", t(ctx, "توضیح کوتاه درباره این مورد.", "A short description for this card."), { font: ctx.f.body, size: 32, lineHeight: 1.45, color: ctx.c.muted, align: ctx.textStart }),
          text("Button", t(ctx, "بیشتر بدانید", "Learn more"), { font: ctx.f.body, weight: 700, size: 30, color: ctx.c.paper, bg: ctx.c.ink, padX: 36, padY: 18, radius: 999, lineHeight: 1.1 }),
        ],
        { align: ctx.start, gap: 22, padding: 56, fill: ctx.c.card, radius: 40 },
      ),
  },
];

export function buildPreset(preset: Preset, lang: PresetLang, background: string): Layer {
  const rtl = lang === "fa";
  return preset.build({
    lang,
    c: paletteFor(background),
    f: FONTS[lang],
    rtl,
    start: rtl ? "end" : "start",
    textStart: rtl ? "right" : "left",
  });
}
