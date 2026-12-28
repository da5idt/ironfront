#!/usr/bin/env node
// Opens the built game in headless Chromium at each window size, presses what
// it is told to, saves a screenshot after every step, and fails on any console
// error. See SKILL.md beside this file for when and how to use it.
//
//   node .claude/skills/verify/play.mjs --out <dir> [--name <label>]
//        [--sizes 1366x657,1280x800] [--keys h,Escape,Tab] [--steps <file.mjs>]
//        [--wait <ms>] [--no-build]
//
// A steps file is for anything the keys list cannot say (clicks, drags, playing
// on). It exports one function:
//   export default async function ({ page, shot, size }) { ... }
// `page` is the Playwright page, `shot(label)` saves a screenshot, `size` is
// { width, height }.
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
// Playwright is installed for the machine, not in package.json, so it is found
// the CommonJS way (which reads NODE_PATH) and not by an import.
const require = createRequire(import.meta.url);

function parseArgs(argv) {
  const args = { sizes: "1366x657,1280x800", keys: "", name: "verify", wait: "500", build: true };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (flag === "--no-build") args.build = false;
    else if (["--out", "--name", "--sizes", "--keys", "--steps", "--wait"].includes(flag)) {
      if (argv[i + 1] === undefined) throw new Error(`${flag} needs a value`);
      args[flag.slice(2)] = argv[++i];
    } else throw new Error(`unknown argument ${flag}`);
  }
  if (!args.out) throw new Error("--out <dir> is required: screenshots go outside the repo");
  return args;
}

function parseSizes(text) {
  return text.split(",").map((part) => {
    const match = /^(\d+)x(\d+)$/.exec(part.trim());
    if (!match) throw new Error(`a size looks like 1366x657, not "${part}"`);
    return { width: Number(match[1]), height: Number(match[2]) };
  });
}

async function startPreview() {
  // vite's own file, not `npx vite`: stopping npx would leave the server behind and this script hanging
  const vite = resolve(root, "node_modules/vite/bin/vite.js");
  const server = spawn(process.execPath, [vite, "preview", "--host", "127.0.0.1", "--port", "0"], {
    cwd: root,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log = "";
  const url = await new Promise((done, fail) => {
    const timer = setTimeout(() => fail(new Error(`vite preview did not start:\n${log}`)), 30_000);
    const read = (chunk) => {
      log += chunk;
      // vite colours its output, so strip the escape codes before looking for the address
      const found = /http:\/\/127\.0\.0\.1:\d+\/?/.exec(log.replace(/\u001b\[[0-9;]*m/g, ""));
      if (found) {
        clearTimeout(timer);
        done(found[0]);
      }
    };
    server.stdout.on("data", read);
    server.stderr.on("data", read);
    server.on("exit", (code) => {
      clearTimeout(timer);
      fail(new Error(`vite preview exited with ${code}:\n${log}`));
    });
  });
  return { url, stop: () => server.kill() };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const sizes = parseSizes(args.sizes);
  const keys = args.keys ? args.keys.split(",").map((key) => key.trim()).filter(Boolean) : [];
  const steps = args.steps ? (await import(pathToFileURL(resolve(args.steps)).href)).default : null;
  if (args.steps && typeof steps !== "function") throw new Error("the steps file has no default function");
  const out = resolve(args.out);
  mkdirSync(out, { recursive: true });

  if (args.build) {
    const built = spawnSync("npm", ["run", "build"], { cwd: root, stdio: "inherit" });
    if (built.status !== 0) throw new Error("npm run build failed");
  }

  const { chromium } = require("playwright");
  const preview = await startPreview();
  const browser = await chromium.launch();
  const problems = [];
  try {
    for (const size of sizes) {
      const tag = `${size.width}x${size.height}`;
      const page = await browser.newPage({ viewport: size, deviceScaleFactor: 1 });
      page.on("console", (message) => {
        if (message.type() === "error") problems.push(`${tag}: console error: ${message.text()}`);
      });
      page.on("pageerror", (error) => problems.push(`${tag}: uncaught: ${error.message}`));
      let count = 0;
      const shot = async (label) => {
        await page.waitForTimeout(Number(args.wait));
        const file = resolve(out, `${args.name}-${String(++count).padStart(2, "0")}-${label}-${tag}.png`);
        await page.screenshot({ path: file });
        console.log(`saved ${file}`);
      };

      await page.goto(preview.url);
      await page.waitForSelector("canvas#game");
      await shot("start");
      for (const key of keys) {
        await page.keyboard.press(key);
        await shot(`key-${key.replace(/[^A-Za-z0-9]+/g, "_")}`);
      }
      if (steps) await steps({ page, shot, size });
      await page.close();
    }
  } finally {
    await browser.close();
    preview.stop();
  }

  if (problems.length > 0) {
    console.error(`\n${problems.length} problem(s):`);
    for (const problem of problems) console.error(`  ${problem}`);
    process.exit(1);
  }
  console.log(`\nNo console errors at ${args.sizes}. Now read the screenshots: this script does not judge them.`);
  process.exit(0);
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
