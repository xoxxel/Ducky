#!/usr/bin/env node
/**
 * Makes one picture with the same API and styles as the app.
 *
 *   npm run ai:image -- --subject "..." --use cover --theme orange --out photo.jpg
 *
 * The passcode comes from DUCKY_PASSCODE only, so it stays out of the shell history. See docs/ai-image.md.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, extname, resolve } from "node:path";
import { parseArgs } from "node:util";

const SITE = "https://ducky-olive.vercel.app";
const THEMES = {
  orange: { tone: "color", mainColor: "#ee5a08", accentColor: "#ffffff" },
  dark: { tone: "dark", mainColor: "#101114", accentColor: "#ff6200" },
  light: { tone: "light", mainColor: "#ffffff", accentColor: "#ff6200" },
};
/** Size, the part of the height that Kardano's templates leave free, and their usual theme. */
const USES = {
  reel: { width: 1080, height: 1920, free: [0.44, 0.78], theme: "orange" },
  cover: { width: 1080, height: 1350, free: [0.42, 0.9], theme: "orange" },
  content: { width: 1080, height: 1350, free: [0.6, 0.9], theme: "dark" },
  compare: { width: 438, height: 440, free: null, theme: "light" },
  end: { width: 1080, height: 1350, free: [0.6, 0.9], theme: "orange" },
};
const USAGE = `Usage: npm run ai:image -- --subject "..." --out photo.jpg [--use ${Object.keys(USES).join("|")}] [--theme ${Object.keys(THEMES).join("|")}] [--color "#rrggbb"] [--skill auto | --look "..."] [--url ${SITE}]`;

// Setting the code and returning lets open connections close; process.exit() here crashes Node on Windows.
function fail(message) {
  console.error(message);
  process.exitCode = 1;
}

function readFlags() {
  try {
    return parseArgs({
      options: {
        subject: { type: "string" },
        use: { type: "string", default: "cover" },
        theme: { type: "string" },
        skill: { type: "string", default: "auto" },
        look: { type: "string" },
        color: { type: "string" },
        out: { type: "string" },
        url: { type: "string", default: process.env.DUCKY_API_URL || SITE },
      },
    }).values;
  } catch (error) {
    fail(`${error.message}\n${USAGE}`);
    return null;
  }
}

async function main() {
  const flags = readFlags();
  if (!flags) return;
  if (!flags.subject?.trim() || !flags.out) return fail(USAGE);
  const use = Object.hasOwn(USES, flags.use) ? USES[flags.use] : null;
  if (!use) return fail(`bad_request: --use must be one of ${Object.keys(USES).join(", ")}.`);
  const themeName = flags.theme ?? use.theme;
  if (!Object.hasOwn(THEMES, themeName)) return fail(`bad_request: --theme must be one of ${Object.keys(THEMES).join(", ")}.`);
  if (flags.color && !/^#[\da-f]{6}$/i.test(flags.color)) return fail("bad_request: --color must look like #ee5a08.");
  const passcode = process.env.DUCKY_PASSCODE?.trim();
  if (!passcode) return fail("bad_passcode: set DUCKY_PASSCODE in the environment first.");

  const { width, height, free } = use;
  const freeArea = free ? { x: 0.04, y: free[0], w: 0.92, h: free[1] - free[0] } : { x: 0, y: 0, w: 1, h: 1 };
  let response;
  try {
    response = await fetch(`${flags.url.replace(/\/+$/, "")}/api/ai/image`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-ducky-passcode": passcode },
      body: JSON.stringify({
        skill: flags.skill,
        look: flags.look,
        subject: flags.subject,
        context: { width, height, use: flags.use, ...THEMES[themeName], ...(flags.color && { mainColor: flags.color }), freeArea },
      }),
    });
  } catch {
    return fail(`offline: couldn't reach ${flags.url}.`);
  }
  const type = response.headers.get("content-type") ?? "";
  if (!response.ok || !type.startsWith("image/")) {
    const answer = await response.json().catch(() => null);
    return fail(`${answer?.error?.code ?? "provider_error"}: ${answer?.error?.message ?? `the server answered ${response.status}.`}`);
  }
  const file = resolve(flags.out);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, Buffer.from(await response.arrayBuffer()));
  const format = type.replace("image/", "");
  if (extname(file).slice(1).toLowerCase().replace("jpg", "jpeg") !== format) {
    console.error(`Note: the picture is a ${format.toUpperCase()}, whatever its name says. "npm run post" reads it either way.`);
  }
  console.log(file);
}

await main();
