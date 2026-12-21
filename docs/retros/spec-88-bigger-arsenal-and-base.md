# Retro: spec #88, bigger arsenal and base

Run 2026-12-21, started by the merge of the spec's last PR. Sources: the planning thread, the build thread and its eleven workers' reports, the four review threads' comments, PRs #99, #101 and #104, and issues #100, #102, #103 and #105.

## What happened

Approved at 8:20 AM Central, build asked for at 8:22 AM, last PR merged at 12:04 PM the same day. PR #99 (Tank, Power Plant, Sell; one review), PR #101 (Rocket Gunner, short of power, prerequisites, Wall, Wall lines, the Computer Opponent breaking through Walls; two reviews) and PR #104 (the Computer Opponent's Tanks and Rocket Gunners; one review). All two-way, all auto-merged. 1,295 tests at the end, up from 1,003. Ten tickets, each built by its own worker, at most four at a time; three branch reviews by workers before the PRs opened. Four issues of deferred review findings wait for triage.

## Findings, most severe first

| # | Category | Finding | Evidence | Fix | Status |
|---|---|---|---|---|---|
| 1 | Coding standards | What a Player remembers was tested only where nothing had changed out of sight. The Computer Opponent stood for good at Walls built over ground it had seen open (held PR #101); a Tank fired at a Building its Player did not see and stood for good if it was gone (found in branch review of #104); a ring three Walls thick still stops a wave (#103). All three are the same gap: tests staged the thing as never seen, not as seen and then changed. | PR #101 review 1, issue #103, PR #104 body | A rule in `CODING_STANDARDS.md`: a test of anything decided from a view stages both cases. Found three times in one round, so it meets the "twice" bar. | In the retro PR |
| 2 | Coding standards | Two acceptance criteria could not both hold and nobody saw it until the build: #92 "the Computer Opponent is never short of power" and #93 "its first Refinery starts no later than on main". The HQ's 50 power is used up by the starting Refinery and the Barracks. A worker chose one and said so; the spec had the numbers to see it on paper. | Worker report for #93, PR #101 body, issue #102 | A planning rule: when a spec adds a cost to something that exists (power, a prerequisite), `/to-tickets` checks each "as early as today" or "no weaker" criterion against it with the spec's own numbers. It would live as a line in `docs/workflow.md` step 2. | Candidate for da5idt |
| 3 | Automated checks | Whole-Match tests pinned to exact Ticks and counts moved in #92, #97 and after a review fix, and each time a worker measured by hand what the base plays. One worker swept 24 pairs of shares with a throwaway script and found four where the two-Opponent Match never ends, one of them next to the shipped pair. The spec #49 retro already asked for one harness in the repo. | Worker reports for #92 and #97, PR #104 body, issue #105 | `npm run measure`: plays the pinned Matches on the current tree and prints wave Ticks, army sizes and the end Tick. A package script, so da5idt decides. The underlying cause (an Opponent with no Ore left and no wave's worth of Units sends nobody) is a ticket for round 5's stronger Opponent. | Candidate for da5idt (second time seen) |
| 4 | Navigation | Every ticket was built alone, and what a ticket broke for a later ticket was written only in a worker's "left undone" list. The Wall ticket left the Computer Opponent taking a Wall for its goal; the build thread caught it from two reports and moved #98 into the same PR. | Worker report for #95, branch review of stage 2 | The brief every worker gets is now in the repo (`docs/agents/build-brief.md`) and asks for "anything another ticket must pick up"; its notes for the build thread say such tickets go in one PR. | In the retro PR |
| 5 | Navigation | The worker brief was written from scratch for this build, in a scratch folder that is lost with the session, as it was for specs #33 and #49. It took the first workers' reports to learn what belongs in it: the code map script must place every new file, the door rules flag some words, generated docs are not committed. | Build thread | `docs/agents/build-brief.md`, with a pointer from `CLAUDE.md` and `docs/workflow.md` step 4. | In the retro PR |
| 6 | Coding standards | The side panel ran out of room and each ticket shaved something: the sound strip is its mute-all button at 1366x657 (#91), buttons lost their hint line there (#95), a locked button shows its reason in place of its cost (#93), and the help screen has no room for a line on Wall lines or prerequisites at 800x600 (#92, #95, #96 each tried and backed out). Each was within the spec's "the strip gives way first"; together they are a design question. | Issues #100 and #102, PR #101 body | None in the repo. A small design ticket for da5idt: what the panel and the help screen give up first, or a scrolling help screen. | Candidate for da5idt |
| 7 | Tool economy | After each squash-merge the build went on from local stage branches. Restarting the pushed branch needed a check that `main` equals the merged head and a cherry-pick of only the newer commits; a first try at merging a stage branch into the squashed history conflicted in fifteen files. `--force-with-lease` failed because GitHub had deleted the branch. | Build thread, after PRs #99 and #101 | Three lines under "Notes for the build thread" in `docs/agents/build-brief.md`. | In the retro PR |
| 8 | Automated checks | `Closes #n` in a PR body did not close the tickets when `tools/auto_merge.py` merged the PR, so ten tickets and the spec were closed by hand. | PRs #99, #101, #104 | As proposed in the spec #2 and #49 retros: `auto_merge.py` closes the issues a PR names. A door-rules file, so da5idt decides. | Candidate for da5idt (fourth time seen) |
| 9 | Coding standards | Words under Avoid reached `main` again: `factory` as a test variable, "fence" and "generator" in comments, "piece" for a Wall of a line. Each was noted by a final review and deferred. | Issues #100, #102, #103, #105, sections on words | As in the spec #49 retro: a word check with an allow list in `tools/check_house_rules.py`. | Candidate for da5idt (second time seen) |
| 10 | Information access | The one spoken line added this round was checked against existing games by web search, which reads page text and not game scripts. The worker said so. | Worker report for #92 | None. ADR 0003's check is as strong as it can be made here; da5idt hears the line when he plays. | No action |

## What worked

- One worker per ticket with a shared brief: ten tickets in under four hours, and only four hand-merged conflicts, all in files where two tickets added a line (`view.ts`, `renderer.ts`, `index.ts`, the docs generator).
- A branch review by a worker before each PR found real bugs the ticket workers could not see alone: an Opponent without an HQ that trained nothing, a Wall line Command that walked two million Cells, a Tank firing at what its Player could not see, and a rejected Command.
- The fresh final review held PR #101 for a bug that both the worker and the branch review had missed, with a reproduction that became the failing test.
- Every worker reported which new tests were seen to fail and which cannot; the final reviewers re-ran some each time.
- Filing deferred findings as issues: nothing from four reviews lives only in a PR comment.

## Open calls for da5idt from this round

None blocks anything. The issues hold the detail.

- The Computer Opponent builds a Power Plant before its first Refinery, which therefore starts about 12 seconds later than before; its first wave leaves at the same Tick (#102). Explained to da5idt in the build thread; the other order was offered.
- A wave still stands for good outside a ring of Walls three thick (#103).
- A Wall line is planned on the real Match, so an unseen Building on a Fogged Cell shortens it; single placement always did the same (#102).
- The Computer Opponent mixes in Tanks and Rocket Gunners only after its first wave, and with some shares near the shipped ones a Match between two Opponents never ends (#105).
- The panel and help screen squeeze of finding 6 (#100, #102).
- New screenshots for the docs site were not made: image files are a one-way door and were kept out of the round.
- Four issues wait for triage: #100, #102, #103, #105.
