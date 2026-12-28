# Development workflow

How a change gets from idea to merged in Ironfront. Agents do the planning, building and reviewing with Matt Pocock's skills (in `.claude/skills/`). da5idt approves the plan and merges risky changes. GitHub Actions run only deterministic checks.

```mermaid
flowchart TD
    A([New work requested]) --> B{How big?}
    B -->|Small| C["/grill-me"]
    B -->|Medium| D["/grill-with-docs"]
    B -->|Large| E["/wayfinder"]
    C --> F["/to-spec: spec issue"]
    D --> F
    E --> F
    F --> G["/to-tickets: sub-issues with blocking edges"]
    G --> H{"da5idt approves tickets?"}
    H -->|Needs changes| F
    H -->|"Yes: ready-for-agent"| I[Agent claims the spec]
    I --> J["/implement-spec: task-graph loop, /tdd per ticket"]
    J --> K["/code-review the branch, fix findings"]
    K --> L["/pr: PR body with a Door line"]
    L --> M[CI checks and door-gate]
    M -->|Red| N[Agent fixes on the branch] --> M
    M -->|"Green, docs only"| R
    M -->|Green| O["Final /code-review in a fresh context"]
    O --> P{door-review comment}
    P -->|Fixes needed| N
    P -->|one-way| Q["da5idt reviews and merges"]
    P -->|two-way| R{"auto-merge gates pass?<br/>label, body, review, checks,<br/>merge window, no freeze"}
    R -->|Not yet| S[Retry every 30 min] --> R
    R -->|Yes| U["Auto-merge, then close the tickets<br/>the PR body names"]
    Q --> V([Merged])
    U --> V
    V --> X{Last PR of a spec's build?}
    X -->|No| J
    X -->|Yes| Y["Build thread closes the spec and starts /retro, unasked"]
    Y --> AA["Retro saved in docs/retros/, fixes in one one-way PR"]
    AA --> L
```

## Steps
1. **Plan.** The agent sizes the work and grills da5idt with `/grill-me`, `/grill-with-docs` or `/wayfinder`.
2. **Spec and tickets.** `/to-spec` writes a spec issue. `/to-tickets` splits it into sub-issues that say which tickets block which. When a spec adds a cost to something that exists (power, a prerequisite), `/to-tickets` checks each "as early as today" or "no weaker" criterion against it with the spec's own numbers, so two tickets never ask for what cannot both hold.
3. **Approval.** da5idt labels the tickets `ready-for-agent`. Nothing is built before this.
4. **Build.** `/implement-spec` works the ticket graph: up to 4 tickets in parallel, one spec at a time, 60 minutes per run. Each ticket has its own worker in its own worktree; what every worker is told is in `docs/agents/build-brief.md`.
5. **Branch review.** `/code-review` checks the branch against `CODING_STANDARDS.md` and the spec, and the agent fixes what it finds. A change under `src/client` is also played in the built game with `.claude/skills/verify/SKILL.md`.
6. **Pull request.** `/pr` writes the body. Its **Door** line says one-way or two-way, following the door table below.
7. **Checks.** CI and `door-gate` run. `door-gate` labels the PR, and the strictest of the PR body, the final review and `tools/door_gate.py` wins.
8. **Final review.** A fresh agent that never saw the build runs `/code-review` by the rules in `REVIEW.md` and comments `door-review: two-way` or `door-review: one-way`. Every finding names its file and line and carries its evidence, and the review skips what CI already decides. Before it comments, it files what it leaves for later (a note, a follow-up, a call for da5idt) as one issue labelled `needs-triage` that links the PR, with at most five items, and its comment links that issue. A finding that lives only in a PR comment is lost. A two-way PR that only adds or edits docs (`review_exempt_paths` in `.github/aihero.yaml`: the docs site's pages and ADRs) skips this step; a rename or a deletion never counts as docs only.
9. **Merge.** da5idt merges one-way doors. Two-way doors auto-merge when every gate passes. Agents never merge. After an auto-merge, `tools/auto_merge.py` closes each issue the PR body names with a closing keyword right before its number ("Closes #12", "Fixes: #12", "Resolves #12", any case; in "Closes #12, #13" only #12) and takes its `in-progress` label off, and the run summary lists what it closed and what it skipped. It closes nothing else: a spec closes only when a PR names it. When da5idt merges a PR, GitHub closes the issues it names; the `in-progress` label is then taken off by the build thread.
10. **Retro.** A retro starts by itself, with no offer and no question to da5idt. When a spec's last PR merges, the build thread closes the spec and any ticket no PR named, adds the `retro` label to the spec, and runs `/retro` on the spec's threads and PRs. A closed spec without the `retro` label is owed a retro, and whoever notices starts it. The retro is saved as `docs/retros/spec-<n>-<slug>.md` with every finding and its status. Fixes the retro is sure of go in the same PR; fixes that are da5idt's call (repo settings, door rules, new dependencies) are listed as candidates. da5idt picks by merging the PR or commenting on it. A retro PR is always one-way.

## Door table
- **Two-way (auto-merge):** new gameplay features, units, buildings and AI behavior; balance and parameter tweaks; bug fixes, tests and refactors inside the game code; docs other than the rules files.
- **One-way (da5idt merges):** CI and GitHub Actions; door rules and `tools/`; `CLAUDE.md`, `CODING_STANDARDS.md`, `REVIEW.md`, `docs/agents/`, this file and the vendored skills; deleting any file that exists on `main`; dependency and lockfile changes; build and deploy config; save-game and map file formats; anything that sends data off the player's machine (network, analytics, telemetry); `LICENSE`, `README.md` and third-party assets (art, sound, fonts).

The path and content rules behind this table live in `.github/aihero.yaml`, and `tests/test_door_gate.py` checks them in CI.

## CI
The `checks` job runs actionlint and then `npm run check`, which is `scripts/check.sh`: the one list of gate commands, run by CI and by every worker before it reports. It compiles the door scripts, runs `tools/check_house_rules.py` (ADR 0002: no clock, DOM or real randomness in `src/sim`, `src/opponent` or `src/game`; and no word that `GLOSSARY.md` lists under _Avoid_ anywhere under `src/`, but for the uses its allow list names with a reason) and the tests for the scripts in `tools/`. Those tests also cover the docs site (`tests/test_docs.py`): the numbers on its how-to-play page match `src/sim/tuning.ts`, its links lead somewhere, every page has the same top bar, and the code map draws. Then it runs the game's own checks on Node 22: `npm run typecheck`, `npm test` and `npm run build`. After the build, `npm run docs:generate` is run once to prove the generated pages still build. There is no linter yet (ADR 0001 keeps dependencies few).

## Auto-merge gates
A two-way PR merges only when all of these hold: the `two-way-door` label, `**Door:** two-way` in the body, a `door-review: two-way` comment from da5idt newer than the last commit (not needed when the PR only adds or edits files that match `review_exempt_paths`, though a `door-review: one-way` comment of any age holds such a PR until a newer review says two-way), all checks green, inside the merge window (any hour, America/Chicago), and no freeze. There is no freeze command; setting the repo variable `MERGE_FREEZE` to `true` pauses all auto-merges. Auto-merge is live: da5idt ended shadow mode on 2026-11-13 by setting the repo variable `AUTO_MERGE_ENABLED` to `true`. Setting it to anything else brings shadow mode back, where a PR that would merge gets the `would-auto-merge` label and da5idt merges it.

## Scheduled jobs
- **auto-merge** (GitHub Actions): every 30 minutes, and on each new PR comment.
- **pages** (GitHub Actions): on each push to `main`, generates the docs pages that are read from the code and from git history (`npm run docs:generate`: the code map, Units and Buildings, the changelog), builds the game and publishes it with the docs site (`public/docs/`, served at `/docs/`) to GitHub Pages at https://da5idt.github.io/ironfront/. It is not a gate: a failed deploy leaves the last published build in place.

No Claude scheduled task runs for this project. There was one, the "Ironfront nightly run" (midnight Central: PR watch, then the retro check, then picking up the next approved spec), and da5idt switched it off on 2026-11-19. Until it is switched back on, those three jobs happen when da5idt asks for them in the project: an approved spec is built when he asks, an open PR is watched by the thread that opened it, and a retro is started by the build thread as step 10 says. There is no daily digest.

## Where things live
| What | Where |
|---|---|
| Settings (login, window, door rules, caps) | `.github/aihero.yaml` |
| House rules and door table | `CLAUDE.md` |
| Review rules | `CODING_STANDARDS.md` (what good code is), `REVIEW.md` (what a review reports) |
| The gate commands | `scripts/check.sh` (`npm run check`) |
| How to play the built game in a headless browser | `.claude/skills/verify/` |
| Issue and label conventions, the brief for ticket workers | `docs/agents/` |
| Domain terms, decisions | `GLOSSARY.md`, `docs/adr/` (created when first needed) |
| Door and merge scripts | `tools/door_gate.py`, `tools/auto_merge.py` |
| Door rule tests | `tests/test_door_gate.py` |
| House rules a script checks | `tools/check_house_rules.py`, `tests/test_house_rules.py` |
| Retros, one per spec | `docs/retros/` |
| Docs site (published with the game) | `public/docs/`; its generated pages come from `npm run docs:generate` (`scripts/architecture-map/`, `scripts/docs/`) |
| Matt's skills (vendored) | `.claude/skills/`, source in `VENDORED_FROM.txt` |
