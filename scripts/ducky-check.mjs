#!/usr/bin/env node
/**
 * Checks a .ducky file with the same rules as the app's Import, without opening the app.
 *
 *   npm run ducky:check -- file.ducky [--links]
 *
 * Post files (docs/posts.md) are checked too.
 * `--links` also downloads every https picture. Exits with 1 when something needs fixing.
 * The format: docs/ducky-format.md.
 */
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { checkDesign } from "../src/studio/check.ts";
import {
  bytesToDataUrl,
  MAX_PICTURE_BYTES,
  sniffPicture,
  unpackDucky,
} from "../src/studio/ducky-file.ts";
import { checkPost, isPostFile } from "../src/studio/kardano/post-file.ts";

const { values: flags, positionals } = parseArgs({
  allowPositionals: true,
  options: { links: { type: "boolean" } },
});
if (positionals.length !== 1) {
  console.error("Usage: npm run ducky:check -- file.ducky [--links]");
  process.exit(2);
}

async function download(url) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(20_000),
    headers: { accept: "image/*" },
  });
  if (!response.ok) throw new Error(`answered ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length > MAX_PICTURE_BYTES) throw new Error("larger than 10 MB");
  const mime = sniffPicture(bytes);
  if (!mime) throw new Error("not a picture");
  return bytesToDataUrl(bytes, mime);
}

/** Without --links, a well-formed https link counts as readable; the app downloads it on import. */
const placeholder = "data:image/png;base64,iVBORw0KGgo=";
const fetchImage = flags.links
  ? download
  : async (url) => (new URL(url).protocol === "https:" ? placeholder : null);

let unpacked;
try {
  unpacked = await unpackDucky(new Uint8Array(readFileSync(positionals[0])), { fetchImage });
} catch (error) {
  console.error(`✗ ${error instanceof Error ? error.message : error}`);
  process.exit(1);
}
if (!unpacked) {
  console.error("✗ This isn't JSON, or a zip with ducky.json.");
  process.exit(1);
}

const raw = unpacked.raw;
if (isPostFile(raw)) {
  // A post file: the app lays the slides out on import, so only the content is checked here.
  let failed = unpacked.missing.length > 0;
  try {
    const { post, problems } = checkPost(raw);
    console.log(`✓ Post “${post.title}”: ${post.slides.length} slides, imported into one folder`);
    for (const [index, slide] of post.slides.entries())
      console.log(
        `    ${index + 1}. ${slide.template}: ${slide.title}${slide.image ? " (picture)" : ""}`,
      );
    for (const problem of problems) console.log(`! ${problem}`);
    if (problems.length) failed = true;
  } catch (error) {
    console.error(`✗ ${error instanceof Error ? error.message : error}`);
    failed = true;
  }
  for (const picture of unpacked.missing)
    console.error(`✗ Picture not found (the slide is laid out without it): ${picture}`);
  if (!flags.links && JSON.stringify(raw).includes('"https://'))
    console.log("  Links weren't downloaded; add --links to try them.");
  console.log("  Text that is too long is only found on import or with npm run post.");
  process.exitCode = failed ? 1 : 0;
} else {
  const designs = Array.isArray(raw?.projects)
    ? raw.projects
    : raw && Array.isArray(raw.layers)
      ? [raw]
      : [];
  let failed = designs.length === 0;
  if (failed) console.error("✗ No designs: give `projects: [...]`, or a design with `layers`.");

  for (const [index, design] of designs.entries()) {
    const label = `Design ${index + 1}${typeof design?.title === "string" ? ` “${design.title}”` : ""}`;
    const { doc, problems } = checkDesign(design);
    if (!doc) {
      failed = true;
      console.error(`✗ ${label}: ${problems.join(" ")}`);
      continue;
    }
    const count = (list) =>
      list.reduce((sum, layer) => sum + 1 + (layer.children ? count(layer.children) : 0), 0);
    console.log(
      `${problems.length ? "!" : "✓"} ${label}: ${doc.width}×${doc.height}, ${count(doc.layers)} layers`,
    );
    for (const problem of problems) console.log(`    ${problem}`);
    if (problems.length) failed = true;
  }
  for (const picture of unpacked.missing) console.error(`✗ Picture not found: ${picture}`);
  if (unpacked.missing.length) failed = true;
  if (!flags.links && JSON.stringify(raw).includes('"https://'))
    console.log("  Links weren't downloaded; add --links to try them.");
  process.exitCode = failed ? 1 : 0;
}
