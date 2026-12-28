# Review rules

For the final review of a pull request (workflow step 8) and for the branch review before it. `CODING_STANDARDS.md` says what good code is here; this file says what a review reports and how much of it.

## What blocks a merge

A finding blocks only when it is one of these:

- The change does not do what its ticket or spec asks, or does something they did not ask for.
- It breaks a rule in `CODING_STANDARDS.md`, an ADR or the door table in `CLAUDE.md`.
- It has a bug you can show: an input or a sequence of steps, and the wrong result.
- A check is red. Say that once and stop; do not review around it.

Everything else is a leftover (below) or is not worth writing down.

## Every finding carries its evidence

Name the file and line, and quote the rule or the spec line it breaks, or give the steps that show the bug. For a change under `src/client`, the evidence comes from the running game (`.claude/skills/verify/SKILL.md`). A finding without evidence is a guess and costs da5idt more to check than it cost to write, so leave it out.

## Skip what CI already checks

`npm run check` (`scripts/check.sh`) and `door-gate` already decide these, so a review does not re-run or report them: types, passing tests, the build, the house rules of ADR 0002, the glossary's Avoid words under `src/`, one-way paths and content, and the docs site tests. Spend the review on what a script cannot see: whether the tests would catch the bug they claim to, whether the change matches the spec, and how it plays.

## Leftovers: at most five

A leftover is a real finding that should not hold this PR. Before filing one, ask the build thread to fix it now when the fix is small and inside the PR's scope; that is cheaper than a ticket.

File what remains as one `needs-triage` issue that links the PR, with at most five items: the five that matter most. Drop the rest. Never file style preferences, or anything in code the PR did not touch. The cap exists because every leftover waits for da5idt to read it, and long lists were not being read.

## How deep, by risk

- **Docs only** (the PR is two-way and only adds or edits files that match `review_exempt_paths` in `.github/aihero.yaml`; a rename or a deletion never counts): no final review. CI and `door-gate` are the gate. A `door-review: one-way` comment, if one is posted, holds the PR until a newer review says two-way.
- **Two-way:** one fresh review.
- **One-way:** one fresh review, then da5idt.

## The comment

End with `door-review: two-way` or `door-review: one-way` on its own line, after the blocking findings (if any) and a link to the leftover issue (if any).
