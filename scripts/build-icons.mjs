#!/usr/bin/env node
/**
 * Packs the Synthline icon set (MIT, https://github.com/itstalentnet/synthline)
 * into public/icons/synthline.json, which the Library fetches on demand.
 *
 *   node scripts/build-icons.mjs <path-to-synthline>/all
 *
 * Each entry is [name, innerSvg]. stroke-width/linecap/linejoin are removed from
 * the shapes and set once on the root <svg> by the app (all icons use round caps),
 * so stroke width stays adjustable. Every icon shares the 24×24 grid.
 */
import fs from "node:fs";
import path from "node:path";

const source = process.argv[2];
if (!source || !fs.existsSync(source)) {
  console.error("Usage: node scripts/build-icons.mjs <synthline>/all");
  process.exit(1);
}

const skip = /^(icon(-\d+)?|icon-name.*)$/i;
const icons = [];
for (const file of fs.readdirSync(source).sort()) {
  if (!file.endsWith(".svg")) continue;
  const name = file.slice(0, -4);
  if (skip.test(name)) continue;
  const svg = fs.readFileSync(path.join(source, file), "utf8");
  if (!/viewBox="0 0 24 24"/.test(svg)) continue;
  const inner = svg.match(/<svg[^>]*>([\s\S]*?)<\/svg>/)?.[1];
  if (!inner) continue;
  const compact = inner
    .replace(/\s+stroke-(width|linecap|linejoin)="[^"]*"/g, "")
    .replace(/>\s+</g, "><")
    .replace(/\s{2,}/g, " ")
    .trim();
  icons.push([name, compact]);
}

const out = path.resolve(import.meta.dirname, "..", "public", "icons", "synthline.json");
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify({ source: "synthline", license: "MIT", icons }));
console.log(`${icons.length} icons → ${path.relative(process.cwd(), out)} (${Math.round(fs.statSync(out).size / 1024)} KB)`);
