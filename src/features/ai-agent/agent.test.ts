import assert from "node:assert/strict";
import { test } from "node:test";
import type { DesignDoc, ShapeLayer, TextLayer } from "../../studio/types.ts";
import { plainText, splitBlocks } from "./blocks.ts";
import { applyBackground, applyStyle, describeDesigns, findLayer, styleProblems } from "./edits.ts";
import { ARGUMENTS, SYSTEM_PROMPT, TOOLS } from "./tools.ts";

const base = { rotation: 0, opacity: 1, locked: false, hidden: false, shadow: false, x: 0, y: 0 };
const title: TextLayer = {
  ...base,
  id: "t1",
  type: "text",
  name: "Title",
  text: "سلام",
  font: "Morabba",
  weight: 800,
  size: 80,
  lineHeight: 1.3,
  letterSpacing: 0,
  align: "center",
  color: "#ffffff",
  bg: null,
  padX: 0,
  padY: 0,
  radius: 0,
  strokeWidth: 0,
  stroke: "#111111",
  fixedWidth: false,
  maxWidth: 900,
};
const prompt: TextLayer = { ...title, id: "t2", name: "Prompt", text: "A brake disc on a dark backdrop", hidden: true };
const card: ShapeLayer = { ...base, id: "s1", type: "shape", name: "Card", shape: "rect", width: 900, height: 300, radius: 30, fill: "#10283a", strokeWidth: 0, stroke: "#111111" };

function doc(): DesignDoc {
  return {
    version: 1,
    id: "d1",
    title: "01 Cover",
    width: 1080,
    height: 1920,
    formatId: "ig-story",
    background: { kind: "solid", color: "#08131f", color2: "#0c0d10", angle: 180, image: null, dim: 0.35 },
    layers: [card, { ...base, id: "g1", type: "group", name: "Block", direction: "column", align: "end", gap: 10, padding: 0, fill: null, radius: 0, children: [title] }, prompt],
    createdAt: 0,
    updatedAt: 0,
  };
}

/* ---------- What the model sees ---------- */

test("the model sees every layer with its colors, and hidden texts such as prompts", () => {
  const [design] = describeDesigns([doc()]) as { background: Record<string, unknown>; layers: Record<string, unknown>[] }[];
  assert.deepEqual(design!.background, { kind: "solid", color: "#08131f" });
  const byId = Object.fromEntries(design!.layers.map((layer) => [layer.id, layer]));
  assert.deepEqual(byId.s1, { id: "s1", type: "shape", name: "Card", shape: "rect", fill: "#10283a" });
  assert.equal(byId.g1!.type, "block");
  assert.deepEqual(byId.t1, { id: "t1", type: "text", name: "Title", in_block: "g1", text: "سلام", color: "#ffffff" });
  assert.equal(byId.t2!.hidden, true);
  assert.equal(byId.t2!.text, "A brake disc on a dark backdrop");
});

/* ---------- Tools ---------- */

test("every tool has a check of its arguments", () => {
  for (const tool of TOOLS) assert.ok(tool.function.name in ARGUMENTS, tool.function.name);
  assert.equal(Object.keys(ARGUMENTS).length, TOOLS.length);
  assert.match(SYSTEM_PROMPT, /Copy button/);
});

test("style arguments: colors are #rrggbb, none removes, empty changes are refused", () => {
  const ok = ARGUMENTS.style_layer.safeParse({ design_id: "d1", layer_id: "s1", fill: "none", opacity: 0.5 });
  assert.ok(ok.success);
  assert.equal((ok.data as { fill: unknown }).fill, null);
  assert.ok(!ARGUMENTS.style_layer.safeParse({ design_id: "d1", layer_id: "s1", color: "orange" }).success);
  assert.ok(!ARGUMENTS.style_layer.safeParse({ design_id: "d1", layer_id: "s1", opacity: 2 }).success);
  assert.ok(!ARGUMENTS.style_layer.safeParse({ design_id: "d1", layer_id: "s1" }).success);
  assert.ok(ARGUMENTS.set_background.safeParse({ design_id: "d1", kind: "gradient", color: "#FF6200", color2: "#08131f", angle: 0 }).success);
  assert.ok(!ARGUMENTS.set_background.safeParse({ design_id: "d1", dim: 1 }).success);
  assert.ok(!ARGUMENTS.generate_background.safeParse({ design_id: "d1", subject: "" }).success);
});

test("a style change touches only what was asked, and says what changed", () => {
  const design = doc();
  const layer = findLayer(design, "t1")!;
  assert.deepEqual(applyStyle(layer, { color: "#FF6200", bg: "#000000" }), ["color", "bg"]);
  assert.equal((layer as TextLayer).color, "#ff6200");
  assert.equal((layer as TextLayer).bg, "#000000");
  assert.equal((layer as TextLayer).text, "سلام");
  assert.deepEqual(applyStyle(layer, { color: "#ff6200" }), []);
  const shape = findLayer(design, "s1")!;
  assert.deepEqual(applyStyle(shape, { fill: null, hidden: true }), ["hidden", "fill"]);
  assert.equal((shape as ShapeLayer).fill, null);
});

test("a style that doesn't fit the layer is reported", () => {
  const design = doc();
  assert.deepEqual(styleProblems(findLayer(design, "s1")!, { color: "#ffffff" }), ["color doesn't apply to a shape layer"]);
  assert.deepEqual(styleProblems(findLayer(design, "t1")!, { color: "#ffffff", opacity: 0.4 }), []);
});

test("a background change keeps what wasn't asked", () => {
  const design = doc();
  assert.deepEqual(applyBackground(design, { kind: "gradient", color2: "#3DF5A8", angle: -90 }), ["kind", "color2", "angle"]);
  assert.deepEqual(design.background, { kind: "blend", color: "#08131f", color2: "#3df5a8", angle: 270, image: null, dim: 0.35 });
  assert.deepEqual(applyBackground(design, { color: "#08131f" }), []);
});

/* ---------- Boxes to copy ---------- */

test("``` blocks become boxes to copy, the rest stays prose", () => {
  const message = "این پرامپت تصویره:\n\n```image prompt\nA glowing brake disc at night.\nNo text.\n```\nبرای اسلاید ۲.";
  assert.deepEqual(splitBlocks(message), [
    { kind: "text", text: "این پرامپت تصویره:" },
    { kind: "code", label: "image prompt", text: "A glowing brake disc at night.\nNo text." },
    { kind: "text", text: "برای اسلاید ۲." },
  ]);
  assert.equal(plainText(message), "این پرامپت تصویره:\n\nA glowing brake disc at night.\nNo text.\n\nبرای اسلاید ۲.");
  assert.deepEqual(splitBlocks("no blocks"), [{ kind: "text", text: "no blocks" }]);
  // A block the model didn't close still shows as a box.
  assert.deepEqual(splitBlocks("```\nhalf"), [{ kind: "code", label: "", text: "half" }]);
});
