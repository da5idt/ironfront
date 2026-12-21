# Build brief: what every ticket worker is told

`/implement-spec` builds each ticket with its own worker. The build thread points every worker at this file and adds only what is particular to the ticket: its number, its base branch, and what the workers beside it are changing.

## Before you start

- Read `CLAUDE.md`, `CODING_STANDARDS.md`, `GLOSSARY.md`, `docs/adr/`, the spec and your ticket (`gh api repos/da5idt/ironfront/issues/<n> --jq .body`). Only `gh api` REST works in cloud sessions; see `docs/agents/issue-tracker.md`.
- Work only in your own git worktree on your own branch `t<n>-<slug>`, made with `git worktree add -b t<n>-<slug> <path outside the main checkout> <base branch>`, then `npm ci` there. The build thread names the base branch. Do not edit or switch branches in the main checkout.
- Never push. Never touch GitHub issues or PRs. The build thread does both.

## While you build

- Build test-first (`.claude/skills/tdd/SKILL.md`). See each new test fail before the change, and keep a list "test, how it was seen to fail" for your report. Say which tests cannot fail that way and why.
- Game rules go in `src/sim` behind `src/sim/index.ts`, numbers in `src/sim/tuning.ts`. `python3 tools/check_house_rules.py` must report 0 breaches.
- Keep to the two-way side of the door table in `CLAUDE.md` unless the build thread says the PR is one-way: no change to `README.md`, package files, `.github/`, `tools/`, `.claude/`, `CLAUDE.md`, `CODING_STANDARDS.md`, `docs/agents/`, `docs/workflow.md` or build config; no image, sound or font file; no file that exists on `main` deleted. Art and sound are generated in code (ADR 0003).
- The door rules also flag some whole words on any changed line; the list is `one_way_content` in `.github/aihero.yaml`. Read it before you write comments.
- A ticket that adds a key adds its help line in `src/client/help.ts` and its row in `public/docs/how-to-play.html`. A new source file is placed on the code map in `scripts/architecture-map/build.py`. `python3 -m pytest tests -q` checks both.
- Other workers build beside you. Keep your changes to shared files (tuning, menus, help, glossary, how-to-play) small and local.

## Before you report

- A ticket that changes `src/client` ends with a run of the built game in headless Chromium (Playwright is installed; `require('playwright')`, `chromium.launch()`) at 1366x657 and 1280x800: press every button and key you touched, no console errors. Screenshots go outside the repo, where the build thread says.
- Merge your base branch into your branch, then run the whole gate: `npm run typecheck && npm test && npm run build && python3 tools/check_house_rules.py && python3 -m pytest tests -q && npm run docs:generate`. Do not commit generated docs pages.
- A whole-Match test pinned to a Tick or a count may move. Change the pin only when you can say why it moved, and say so in a comment beside it and in your report.

## Your report

Short: branch and head commit; what was built; the "test, how it was seen to fail" list; screenshots; every departure from the spec and every call for da5idt; anything left undone, above all anything another ticket must pick up.

## Notes for the build thread

- Stages: merge finished ticket branches into a local stage branch, run the gate, then a branch review (`/code-review`) by a worker that also plays the merged game, before the PR opens. Ask for the fresh final review as soon as the PR is ready.
- Read each worker's "left undone" list before choosing what goes in a PR. A ticket that leaves another ticket's behaviour broken until a later ticket lands (in spec #88, the Wall and the Computer Opponent's wave goals) goes in the same PR as that later ticket.
- PRs are squash-merged and the remote branch is deleted on merge. To go on from a local stage branch after a merge: check that `git diff origin/main <merged head>` is empty, restart the pushed branch from `origin/main`, and cherry-pick only the commits made since that head. Push without `--force-with-lease`: the remote branch is gone, so the lease is stale.
