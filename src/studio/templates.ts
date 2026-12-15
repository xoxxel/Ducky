import { formatById } from "@/studio/formats";
import kardano from "@/studio/kardano/templates.json";
import type { Background, DesignDoc, Layer, ShapeLayer, TextLayer } from "@/studio/types";

export type Template = {
  id: string;
  name: string;
  description: string;
  build: () => DesignDoc;
};

function background(color: string): Background {
  return { kind: "solid", color, color2: "#0c0d10", angle: 180, image: null, dim: 0.35 };
}

function text(id: string, partial: Partial<TextLayer> & Pick<TextLayer, "text" | "x" | "y">): TextLayer {
  return {
    id,
    type: "text",
    name: partial.text.split("\n")[0]?.slice(0, 32) || "Text",
    rotation: 0,
    opacity: 1,
    locked: false,
    hidden: false,
    shadow: false,
    font: "Satoshi",
    weight: 500,
    size: 36,
    lineHeight: 1.2,
    letterSpacing: 0,
    align: "center",
    color: "#f4f4f5",
    bg: null,
    padX: 0,
    padY: 0,
    radius: 0,
    strokeWidth: 0,
    stroke: "#111111",
    fixedWidth: false,
    maxWidth: 860,
    ...partial,
  };
}

function shape(id: string, partial: Partial<ShapeLayer> & Pick<ShapeLayer, "x" | "y" | "width" | "height">): ShapeLayer {
  return {
    id,
    type: "shape",
    name: "Shape",
    shape: "rect",
    rotation: 0,
    opacity: 1,
    locked: false,
    hidden: false,
    shadow: false,
    radius: 0,
    fill: "#f4f4f5",
    strokeWidth: 0,
    stroke: "#111111",
    ...partial,
  };
}

function design(formatId: string, title: string, color: string, layers: Layer[]): DesignDoc {
  const format = formatById(formatId);
  return {
    version: 1,
    id: "template",
    title,
    width: format.w,
    height: format.h,
    formatId,
    background: background(color),
    layers,
    createdAt: 0,
    updatedAt: 0,
  };
}

/** Made by `npm run post:templates`; change the layout in kardano/posts.ts, not in the JSON. */
const KARDANO: Template[] = kardano.map(({ doc, ...template }) => ({ ...template, build: () => structuredClone(doc) as DesignDoc }));

export const TEMPLATES: Template[] = [
  ...KARDANO,
  {
    id: "quiet-launch",
    name: "Quiet launch",
    description: "Portrait · product",
    build: () =>
      design("ig-portrait", "Quiet launch", "#121318", [
        text("ql-kicker", {
          text: "FIELD NOTE",
          x: 540,
          y: 430,
          size: 22,
          weight: 600,
          letterSpacing: 6,
          color: "#9b9ca6",
        }),
        text("ql-title", {
          text: "Make the post.\nLeave the noise.",
          x: 540,
          y: 620,
          font: "Oddval",
          weight: 600,
          size: 92,
          lineHeight: 1.02,
          color: "#f5f5f6",
        }),
        text("ql-body", {
          text: "A studio for people who publish\nmore than they decorate.",
          x: 540,
          y: 900,
          size: 32,
          weight: 400,
          lineHeight: 1.4,
          color: "#a7a8b2",
        }),
        shape("ql-rule", { x: 540, y: 1048, width: 56, height: 2, fill: "#8eb4ff" }),
        text("ql-foot", {
          text: "NORTHLINE",
          x: 540,
          y: 1148,
          size: 18,
          weight: 600,
          letterSpacing: 5,
          color: "#8e8f99",
        }),
      ]),
  },
  {
    id: "quote",
    name: "Quote",
    description: "Square · editorial",
    build: () =>
      design("ig-square", "Quote", "#1a1714", [
        text("q-mark", {
          text: "“",
          x: 540,
          y: 250,
          font: "Oddval",
          weight: 600,
          size: 150,
          color: "#c4a574",
          opacity: 0.9,
        }),
        text("q-body", {
          text: "Clarity is a\ncompetitive advantage.",
          x: 540,
          y: 500,
          font: "Oddval",
          weight: 600,
          size: 72,
          lineHeight: 1.06,
          color: "#f6f1e8",
        }),
        shape("q-rule", { x: 540, y: 720, width: 48, height: 2, fill: "#c4a574" }),
        text("q-by", {
          text: "STUDIO NOTES",
          x: 540,
          y: 790,
          size: 20,
          weight: 600,
          letterSpacing: 4,
          color: "#b7aa9a",
        }),
      ]),
  },
  {
    id: "members",
    name: "Members note",
    description: "Portrait · offer",
    build: () =>
      design("ig-portrait", "Members note", "#101418", [
        text("m-kicker", {
          text: "MEMBERS",
          x: 540,
          y: 380,
          size: 22,
          weight: 600,
          letterSpacing: 6,
          color: "#8ea0aa",
        }),
        text("m-num", {
          text: "20%",
          x: 540,
          y: 580,
          font: "Oddval",
          weight: 600,
          size: 188,
          lineHeight: 0.9,
          color: "#f4f4f5",
        }),
        text("m-sub", {
          text: "off the archive",
          x: 540,
          y: 820,
          size: 42,
          weight: 500,
          color: "#d5dde3",
        }),
        text("m-pill", {
          text: "Through Sunday",
          x: 540,
          y: 980,
          size: 30,
          weight: 500,
          color: "#d7e4ec",
          bg: "#243038",
          padX: 28,
          padY: 14,
          radius: 999,
        }),
        text("m-code", {
          text: "CODE  QUIET",
          x: 540,
          y: 1140,
          size: 20,
          weight: 600,
          letterSpacing: 3,
          color: "#8ea0aa",
        }),
      ]),
  },
  {
    id: "open-studio",
    name: "Open studio",
    description: "Story · event",
    build: () =>
      design("ig-story", "Open studio", "#0e0f12", [
        text("s-date", {
          text: "18 MAR",
          x: 540,
          y: 520,
          size: 26,
          weight: 600,
          letterSpacing: 5,
          color: "#8eb4ff",
        }),
        text("s-title", {
          text: "Open\nstudio",
          x: 540,
          y: 780,
          font: "Oddval",
          weight: 600,
          size: 132,
          lineHeight: 0.95,
          color: "#f5f5f6",
        }),
        shape("s-rule", { x: 540, y: 1080, width: 48, height: 2, fill: "#3e3f4a" }),
        text("s-where", {
          text: "6–9 pm   ·   Hayes Street",
          x: 540,
          y: 1180,
          size: 34,
          weight: 400,
          color: "#b7b8c2",
        }),
        text("s-cta", {
          text: "RSVP in bio",
          x: 540,
          y: 1420,
          size: 30,
          weight: 500,
          color: "#121318",
          bg: "#f3f3f5",
          padX: 28,
          padY: 14,
          radius: 999,
        }),
      ]),
  },
  {
    id: "field-note",
    name: "Field note",
    description: "LinkedIn · light",
    build: () =>
      design("li-link", "Field note", "#f3f0e8", [
        shape("f-bar", { x: 18, y: 313.5, width: 8, height: 627, fill: "#1c1b19" }),
        text("f-kicker", {
          text: "FIELD NOTE",
          x: 640,
          y: 200,
          size: 18,
          weight: 600,
          letterSpacing: 4,
          color: "#6e675c",
        }),
        text("f-title", {
          text: "Ship less noise.",
          x: 640,
          y: 300,
          font: "Oddval",
          weight: 600,
          size: 68,
          color: "#1c1b19",
        }),
        text("f-body", {
          text: "A short argument for quieter launches,\nwritten for people who still read.",
          x: 640,
          y: 430,
          size: 28,
          weight: 400,
          lineHeight: 1.35,
          color: "#5c564c",
        }),
      ]),
  },
  {
    id: "thumbnail",
    name: "Thumbnail",
    description: "YouTube · title card",
    build: () =>
      design("yt-thumb", "Thumbnail", "#141416", [
        text("t-ep", {
          text: "EPISODE  04",
          x: 640,
          y: 210,
          size: 22,
          weight: 600,
          letterSpacing: 4,
          color: "#8eb4ff",
        }),
        text("t-title", {
          text: "Why most posts\nfeel loud",
          x: 640,
          y: 370,
          font: "Oddval",
          weight: 600,
          size: 80,
          lineHeight: 1.02,
          color: "#f5f5f6",
        }),
        shape("t-rule", { x: 640, y: 530, width: 72, height: 3, fill: "#f3f3f5" }),
      ]),
  },
  {
    id: "carousel",
    name: "Carousel cover",
    description: "Portrait · series",
    build: () =>
      design("ig-portrait", "Carousel cover", "#221f1b", [
        text("c-num", {
          text: "01   /   07",
          x: 540,
          y: 460,
          size: 24,
          weight: 500,
          letterSpacing: 2,
          color: "#c4a574",
        }),
        text("c-title", {
          text: "Write the caption\nbefore the layout.",
          x: 540,
          y: 680,
          font: "Oddval",
          weight: 600,
          size: 76,
          lineHeight: 1.06,
          color: "#f6f1e8",
        }),
        text("c-swipe", {
          text: "Swipe",
          x: 540,
          y: 980,
          size: 26,
          weight: 500,
          letterSpacing: 1,
          color: "#c4a574",
        }),
      ]),
  },
  {
    id: "edition",
    name: "Edition",
    description: "Square · announcement",
    build: () =>
      design("ig-square", "Edition", "#efece4", [
        shape("e-frame", {
          x: 540,
          y: 540,
          width: 960,
          height: 960,
          fill: null,
          strokeWidth: 2,
          stroke: "#1c1b19",
        }),
        text("e-kicker", {
          text: "NOW SHIPPING",
          x: 540,
          y: 390,
          size: 20,
          weight: 600,
          letterSpacing: 4,
          color: "#6e675c",
        }),
        text("e-title", {
          text: "Edition 02",
          x: 540,
          y: 520,
          font: "Oddval",
          weight: 600,
          size: 104,
          color: "#1c1b19",
        }),
        text("e-body", {
          text: "Linen, ink, and a slower\nrelease calendar.",
          x: 540,
          y: 720,
          size: 32,
          weight: 400,
          lineHeight: 1.4,
          color: "#5c564c",
        }),
      ]),
  },
];

export function templateById(id: string): Template | undefined {
  return TEMPLATES.find((item) => item.id === id);
}
