// The frame every generated docs page shares with the hand-written ones in
// public/docs/: the same top bar, the same footer. tests/test_docs.py holds
// the two sets of links together, so a page added here is added there too.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
export const DOCS = resolve(ROOT, "public/docs");
export const REPO = "https://github.com/da5idt/ironfront";

export const PAGES = [
  ["index.html", "The game"],
  ["how-to-play.html", "How to play"],
  ["reference.html", "Units and Buildings"],
  ["roadmap.html", "Roadmap"],
  ["changelog.html", "Changelog"],
  ["how-we-built-it.html", "How we built it"],
  ["code-map.html", "Code map"],
];

/** Text made safe to put inside HTML. Every value that comes from the code or from git goes through here. */
export function esc(text) {
  return String(text).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
}

/** Writes one docs page. `body` is HTML the caller has already made safe. `broad` gives wide tables the room of the whole window. */
export function writePage(file, title, description, body, { broad = false } = {}) {
  const nav = PAGES.map(([href, name]) => `  <a class="page" href="${href}"${href === file ? ' aria-current="page"' : ""}>${name}</a>`).join("\n");
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · Ironfront</title>
<meta name="description" content="${esc(description)}">
<link rel="stylesheet" href="docs.css">
</head>
<body>
<header class="topbar"><nav aria-label="Docs">
  <a class="brand" href="index.html">Ironfront</a>
${nav}
  <a class="play" href="../">Play</a>
</nav></header>
<main class="doc${broad ? " broad" : ""}">
${body.trim()}
<footer class="site">Ironfront is an original game under the MIT license. It is a hobby project and is not affiliated with any existing game or publisher. <a href="${REPO}">Source on GitHub</a>.</footer>
</main>
</body>
</html>
`;
  mkdirSync(DOCS, { recursive: true });
  writeFileSync(resolve(DOCS, file), html);
}
