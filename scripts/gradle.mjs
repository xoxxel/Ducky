#!/usr/bin/env node
/**
 * Runs the Android Gradle wrapper on any OS: `gradlew.bat` on Windows, `./gradlew` elsewhere.
 * Usage: node scripts/gradle.mjs assembleDebug
 */
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const androidDir = join(dirname(dirname(fileURLToPath(import.meta.url))), "android");
const windows = process.platform === "win32";
const child = spawn(windows ? "gradlew.bat" : "./gradlew", process.argv.slice(2), {
  cwd: androidDir,
  stdio: "inherit",
  shell: windows,
});
child.on("error", (err) => {
  console.error("[gradle] failed to start the Gradle wrapper:", err?.message || err);
  process.exit(127);
});
child.on("exit", (code) => process.exit(code ?? 1));
