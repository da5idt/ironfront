# Build brief: for ticket workers, and for the build thread that runs them

`/implement-spec` builds each ticket with its own worker. The build thread points every worker at this file and adds only what is particular to the ticket: its number, its base branch, and what the workers beside it are changing. Every section but the last is for the worker. The last, "Notes for the build thread", is for the build thread alone: it pushes and opens PRs, a worker never does.

## Before you start

- Read `CLAUDE.md`, `CODING_STANDARDS.md`, `GLOSSARY.md`, `docs/adr/`, the spec and your ticket (`gh api repos/da5idt/ironfront/issues/<n> --jq .body`). Only `gh api` REST works in cloud sessions; see `docs/agents/issue-tracker.md`.
- Work only in your own git worktree on your own branch `t<n>-<slug>`, made with `git worktree add -b t<n>-<slug> .claude/worktrees/t<n> <base branch>` (that folder is in `.gitignore`), then `npm ci` there. The build thread names the base branch. Do not edit or switch branches in the main checkout.
- Never push. Never touch GitHub issues or PRs. The build thread does both.

## While you build

- Build test-first (`.claude/skills/tdd/SKILL.md`). See each new test fail before the change, and keep a list "test, how it was seen to fail" for your report. Say which tests cannot fail that way and why.
- Game rules go in `src/sim` behind `src/sim/index.ts`, numbers in `src/sim/tuning.ts`. `python3 tools/check_house_rules.py` must report 0 breaches. It also fails on a word that `GLOSSARY.md` lists under _Avoid_, anywhere under `src/`: code, comments, tests and on-screen text. Use the glossary's term. Where the word is an honest use with another meaning, say so in your report and do not add it to the allow list in the script yourself: `tools/` is one-way.
- Keep to the two-way side of the door table in `CLAUDE.md` unless the build thread says the PR is one-way. The paths behind the table are `one_way_paths` in `.github/aihero.yaml`; read both before you start. Art and sound are generated in code (ADR 0003), since an image, sound or font file is one-way.
- The door rules also flag text on any changed line, comments included: the patterns are `one_way_content` in `.github/aihero.yaml`. Some match a whole word, others match anywhere in a line. Read them before you write comments.
- A ticket that adds a key adds its help line in `src/client/help.ts` and its row in `public/docs/how-to-play.html`. No test holds a key to its help line or its row, so check both yourself. A new source file is placed on the code map in `scripts/architecture-map/build.py`; `tests/test_docs.py` fails without it.
- Other workers build beside you. Keep your changes to shared files (tuning, menus, help, glossary, how-to-play) small and local.

## Before you report

- A ticket that changes `src/client` ends with a run of the built game in headless Chromium (Playwright is installed; `require('playwright')`, `chromium.launch()`) at 1366x657 and 1280x800: press every button and key you touched, no console errors. Screenshots go outside the repo, where the build thread says.
- Merge your base branch into your branch, then run the whole gate: `npm run typecheck && npm test && npm run build && python3 tools/check_house_rules.py && python3 -m unittest discover -s tests && npm run docs:generate` (the commands CI runs). Do not commit generated docs pages.
- A whole-Match test pinned to a Tick or a count may move. When one does, run `npm run measure` on your base branch and on your branch: it plays the whole Matches on Riverford that the tests pin, from the tests' own staging (`src/opponent/testing/stage.ts`), and prints the Tick each wave sets off, the army sizes at that Tick, and the Tick and result at the end. Write no script of your own for this. Change the pin only when you can say why it moved, and say so in a comment beside it and in your report, with the lines of the two runs that differ. It is not part of the gate and does not run in CI.

## Your report

Short: branch and head commit; what was built; the "test, how it was seen to fail" list; screenshots; every departure from the spec and every call for da5idt; anything left undone, above all anything another ticket must pick up.

## Notes for the build thread

- Stages: merge finished ticket branches into a local stage branch, run the gate, then a branch review (`/code-review`) by a worker that also plays the merged game, before the PR opens. Ask for the fresh final review as soon as the PR is ready.
- Read each worker's "left undone" list before choosing what goes in a PR. A ticket that leaves another ticket's behaviour broken until a later ticket lands (in spec #88, the Wall and the Computer Opponent's wave goals) goes in the same PR as that later ticket.
- PRs are squash-merged and the remote branch is deleted on merge. To go on from a local stage branch after a merge: check that `git diff origin/main <merged head>` is empty, restart the pushed branch from `origin/main`, and cherry-pick only the commits made since that head. Push without `--force-with-lease`: the remote branch is gone, so the lease is stale.
