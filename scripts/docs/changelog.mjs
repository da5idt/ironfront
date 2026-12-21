// Writes public/docs/changelog.html: every pull request merged into this
// branch, newest first, read from git history. No network call: a squash merge
// carries its pull request number in the subject, and a merge commit carries
// the title in its body.
// Usage: node scripts/docs/changelog.mjs   (needs full history: fetch-depth 0)
import { execFileSync } from "node:child_process";
import { REPO, ROOT, esc, writePage } from "./page.mjs";

const git = (...args) => execFileSync("git", ["-C", ROOT, ...args], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
// Fields end with the unit separator and commits with the record separator, which no commit message holds.
const log = git("log", "--first-parent", "--format=%cs%x1f%s%x1f%b%x1e");

const merged = [];
for (const record of log.split("\x1e")) {
  const [date, subject, body = ""] = record.replace(/^\s+/, "").split("\x1f");
  if (!date || !subject) continue;
  const mergeCommit = /^Merge pull request #(\d+) from /.exec(subject);
  const squash = /^(.*) \(#(\d+)\)$/.exec(subject);
  if (mergeCommit) {
    const title = body.split("\n").find((line) => line.trim() !== "") ?? subject;
    merged.push({ date, number: Number(mergeCommit[1]), title: title.trim() });
  } else if (squash) {
    merged.push({ date, number: Number(squash[2]), title: squash[1] });
  }
}

const shallow = git("rev-parse", "--is-shallow-repository").trim() === "true";
const byDay = new Map();
for (const pr of merged) byDay.set(pr.date, [...(byDay.get(pr.date) ?? []), pr]);
const day = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
const sections = [...byDay].map(([date, prs]) => `<h2>${esc(day(date))}</h2>
<ul>
${prs.map((pr) => `  <li>${esc(pr.title)} <a href="${REPO}/pull/${pr.number}">#${pr.number}</a></li>`).join("\n")}
</ul>`).join("\n\n");

writePage("changelog.html", "Changelog", "Every change merged into Ironfront, newest first.", `
<h1>Changelog</h1>
<p class="lede">Every pull request merged into the game, newest first. The list is read from the project's history each time the site is published.</p>
${shallow ? '<p class="note">Only the newest part of the history was at hand when this page was made, so the list is cut short.</p>' : ""}
${sections || "<p>No merged pull request was found in the history.</p>"}
`);
console.log(`changelog: ${merged.length} pull requests over ${byDay.size} days${shallow ? " (shallow history)" : ""} -> public/docs/changelog.html`);
