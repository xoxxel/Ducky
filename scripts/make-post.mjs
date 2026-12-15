#!/usr/bin/env node
/**
 * Makes finished posts from a post file.
 *
 *   npm run post -- post.json [--out folder] [--scale 2]
 *
 * Writes one PNG per slide and one .ducky file with every slide, which can be imported in the app
 * and edited. Exits with 2 when a slide needs attention (e.g. too much text). See docs/posts.md.
 *
 * `--templates` rebuilds the templates shown in the app (src/studio/kardano/templates.json).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { chromium } from "playwright";
import { createServer } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const { values: flags, positionals } = parseArgs({
  allowPositionals: true,
  options: { out: { type: "string" }, scale: { type: "string", default: "2" }, templates: { type: "boolean" } },
});
const input = flags.templates ? join(root, "docs/post-templates.json") : positionals[0];
if (!input) {
  console.error("Usage: npm run post -- post.json [--out folder] [--scale 2]");
  process.exit(1);
}

const post = JSON.parse(readFileSync(input, "utf8"));
const slides = post.slides ?? [];
const TEMPLATES = ["reel", "cover", "content", "compare", "end"];
const THEMES = ["orange", "dark", "light"];
const MIME = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp" };

function fail(message) {
  console.error(message);
  process.exit(1);
}

function readPhoto(image, where) {
  if (!image) return undefined;
  const raw = typeof image === "string" ? { file: image } : image;
  const file = resolve(dirname(input), raw.file ?? "");
  const mime = MIME[extname(file).toLowerCase()];
  if (!raw.file || !existsSync(file)) fail(`${where}: picture not found: ${raw.file}`);
  if (!mime) fail(`${where}: use a PNG, JPEG or WebP picture.`);
  const box = raw.subject;
  if (box && !(Array.isArray(box) && box.length === 4 && box.every((n) => n >= 0 && n <= 1) && box[0] < box[2] && box[1] < box[3])) {
    fail(`${where}: "subject" must be [left, top, right, bottom] between 0 and 1.`);
  }
  return { src: `data:${mime};base64,${readFileSync(file).toString("base64")}`, subject: box };
}

if (slides.length === 0) fail("The post has no slides.");
const carousel = slides.filter((slide) => slide.template !== "reel");
const ready = slides.map((slide, index) => {
  const where = `Slide ${index + 1}`;
  if (!TEMPLATES.includes(slide.template)) fail(`${where}: template must be one of ${TEMPLATES.join(", ")}.`);
  if (slide.theme && !THEMES.includes(slide.theme)) fail(`${where}: theme must be one of ${THEMES.join(", ")}.`);
  if (typeof slide.title !== "string" || !slide.title.trim()) fail(`${where}: a title is needed.`);
  if (slide.template === "compare" && slide.sides?.length !== 2) fail(`${where}: "compare" needs two sides.`);
  const inCarousel = slide.template !== "reel" && carousel.length > 1 && !flags.templates;
  return {
    ...(inCarousel ? { page: carousel.indexOf(slide) + 1, total: carousel.length } : {}),
    ...slide,
    image: readPhoto(slide.image, where),
    sides: slide.sides?.map((side) => ({ ...side, image: readPhoto(side.image, where) })),
  };
});

const fontFaces = readFileSync(join(root, "src/styles.css"), "utf8").match(/@font-face\s*{[^}]*}/g).join("\n");
const server = await createServer({
  root,
  configFile: false,
  logLevel: "error",
  resolve: { alias: { "@": join(root, "src") } },
  server: { host: "127.0.0.1", port: 0, hmr: false, watch: null },
  plugins: [
    {
      name: "ducky-post-page",
      configureServer(vite) {
        vite.middlewares.use("/__post", (_request, response) => {
          response.setHeader("content-type", "text/html; charset=utf-8");
          response.end(`<!doctype html><style>${fontFaces}</style><script type="module" src="/src/studio/kardano/page.ts"></script>`);
        });
      },
    },
  ],
});

let attention = false;
let browser;
try {
  await server.listen();
  const local = process.env.CHROMIUM_PATH ?? "/opt/pw-browsers/chromium";
  browser = await chromium.launch(existsSync(local) ? { executablePath: local } : {});
  const page = await browser.newPage();
  page.on("pageerror", (error) => console.error(error.message));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/__post`);
  await page.waitForFunction(() => "duckyMake" in window);

  const title = post.title ?? basename(input, extname(input));
  const out = resolve(flags.out ?? join("posts-out", title.replace(/[^\p{L}\p{N}]+/gu, "-")));
  if (!flags.templates) mkdirSync(out, { recursive: true });
  const folder = { id: crypto.randomUUID(), name: title.slice(0, 40), createdAt: Date.now() };
  const projects = [];
  for (const [index, slide] of ready.entries()) {
    const made = await page.evaluate(([s, scale, empty]) => window.duckyMake(s, scale, empty), [slide, flags.templates ? 1 : Number(flags.scale), !!flags.templates]);
    for (const problem of made.problems) {
      attention = true;
      console.error(`Slide ${index + 1}: ${problem}`);
    }
    if (flags.templates) {
      projects.push({ id: slide.id, name: slide.name, description: slide.description, doc: { ...made.doc, title: slide.name, createdAt: 0, updatedAt: 0 } });
      continue;
    }
    const number = String(index + 1).padStart(2, "0");
    const file = join(out, `${number}-${slide.template}.png`);
    writeFileSync(file, Buffer.from(made.png, "base64"));
    console.log(file);
    // Newest first in the app, so later slides get an earlier time and the order stays right.
    const time = Date.now() - index * 1000;
    projects.push({ ...made.doc, title: `${number} ${made.doc.title}`.slice(0, 80), folderId: folder.id, createdAt: time, updatedAt: time, thumb: made.thumb });
  }
  if (flags.templates) {
    writeFileSync(join(root, "src/studio/kardano/templates.json"), `${JSON.stringify(projects, null, 1)}\n`);
  } else {
    const file = join(out, `${title.replace(/[^\p{L}\p{N}]+/gu, "-")}.ducky`);
    writeFileSync(file, JSON.stringify({ app: "ducky", version: 1, exportedAt: Date.now(), folders: [folder], projects }));
    console.log(file);
  }
} finally {
  await browser?.close();
  await server.close();
}
process.exit(attention ? 2 : 0);
