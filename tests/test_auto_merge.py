"""auto_merge.py run as the workflow runs it, against the fake `gh` in fake_gh.py.

Each case writes one repo's pull requests and issues to a state file, puts the
fake first on PATH, runs the real script, and reads back what the fake was left
holding and what it was asked.
"""
import json
import os
import pathlib
import shutil
import subprocess
import sys
import tempfile
import unittest

import yaml

ROOT = pathlib.Path(__file__).resolve().parent.parent
REPO = "acme/game"
HUMAN = yaml.safe_load((ROOT / ".github/aihero.yaml").read_text())["human"]


def pull(number, body, **over):
    """An open pull request that passes every gate."""
    return {"number": number, "body": "**Door:** two-way\n\n" + body, "isDraft": False,
            "commits": [{"committedDate": "2026-12-01T10:00:00Z"}],
            "comments": [{"author": {"login": HUMAN}, "body": "door-review: two-way",
                          "createdAt": "2026-12-01T11:00:00Z"}],
            "labels": [{"name": "two-way-door"}],
            "files": [changed("src/sim/tuning.ts")], "changedFiles": 1,
            "checks": [{"name": "checks", "state": "SUCCESS"}], **over}


def changed(filename, status="modified", **over):
    """One entry of a pull request's file list, as the REST API gives it."""
    return {"filename": filename, "status": status, **over}


def ticket(*labels, state="open", **over):
    return {"state": state, "state_reason": None, "labels": list(labels), **over}


class AutoMerge(unittest.TestCase):
    def setUp(self):
        self.dir = pathlib.Path(tempfile.mkdtemp())
        # The repo's own rules, with the two that depend on the hour and on an
        # outside command pinned, so a case passes at any time of day.
        cfg = yaml.safe_load((ROOT / ".github/aihero.yaml").read_text())
        cfg.update(merge_window=[0, 24], freeze_command="")
        (self.dir / ".github").mkdir()
        (self.dir / ".github/aihero.yaml").write_text(yaml.safe_dump(cfg))
        (self.dir / "bin").mkdir()
        shutil.copy(ROOT / "tests/fake_gh.py", self.dir / "bin/gh")
        (self.dir / "bin/gh").chmod(0o755)
        self.state_path = self.dir / "state.json"
        self.summary_path = self.dir / "summary.md"

    def tearDown(self):
        shutil.rmtree(self.dir)

    def run_script(self, prs, issues, enabled=True, forbidden=()):
        self.state_path.write_text(json.dumps(
            {"repo": REPO, "prs": prs, "issues": {str(n): i for n, i in issues.items()},
             "forbidden": list(forbidden)}))
        env = {**os.environ, "PATH": f"{self.dir / 'bin'}{os.pathsep}{os.environ['PATH']}",
               "FAKE_GH_STATE": str(self.state_path), "GITHUB_REPOSITORY": REPO,
               "GITHUB_STEP_SUMMARY": str(self.summary_path),
               "ENABLED": "true" if enabled else ""}
        env.pop("MERGE_FREEZE", None)
        self.result = subprocess.run([sys.executable, str(ROOT / "tools/auto_merge.py")],
                                     cwd=self.dir, env=env, capture_output=True, text=True)
        self.state = json.loads(self.state_path.read_text())
        self.summary = self.summary_path.read_text() if self.summary_path.exists() else ""
        return self.state

    def issue(self, n):
        return self.state["issues"][str(n)]

    def writes(self):
        """Every call that changes an issue."""
        return [c for c in self.state["calls"] if c[0] == "api" and "-X" in c]

    def assert_ran_clean(self):
        self.assertEqual(self.result.returncode, 0, self.result.stderr)

    def test_closes_each_issue_named_with_a_closing_keyword(self):
        body = "Closes #12, fixes: #13\nRESOLVES #14 and closes #12 again"
        state = self.run_script(
            [pull(50, body)],
            {12: ticket("enhancement", "in-progress"), 13: ticket("in-progress"),
             14: ticket("bug", "in-progress")})
        self.assert_ran_clean()
        self.assertTrue(state["prs"][0]["merged"])
        for n in (12, 13, 14):
            self.assertEqual(self.issue(n)["state"], "closed")
            self.assertEqual(self.issue(n)["state_reason"], "completed")
            self.assertNotIn("in-progress", self.issue(n)["labels"])
        self.assertEqual(self.issue(12)["labels"], ["enhancement"])
        closes = [c for c in self.writes() if "PATCH" in c]
        self.assertEqual(len(closes), 3, "an issue named twice is closed once")

    def test_what_was_closed_is_in_the_step_summary(self):
        self.run_script([pull(50, "Closes #12\nCloses #13")],
                        {12: ticket("in-progress"), 13: ticket("in-progress")})
        self.assert_ran_clean()
        self.assertIn("#50: merged (two-way door)", self.summary)
        self.assertIn("#50: closed #12, #13", self.summary)

    def test_an_issue_only_mentioned_stays_open(self):
        body = ("Part of #20. See #21, and closes the gap left by #22.\n"
                "Closes #12, #23\nCloses acme/other#24, discloses #25, closes#26")
        mentioned = (20, 21, 22, 23, 24, 25, 26)
        self.run_script([pull(50, body)],
                        {12: ticket("in-progress"), **{n: ticket("in-progress") for n in mentioned}})
        self.assert_ran_clean()
        self.assertEqual(self.issue(12)["state"], "closed")
        for n in mentioned:
            self.assertEqual(self.issue(n), ticket("in-progress"), f"#{n} was touched")

    def test_a_pull_request_a_closed_issue_and_a_missing_number_are_skipped(self):
        other_pr = ticket(pull_request=True)
        long_closed = ticket("in-progress", state="closed", state_reason="not_planned")
        self.run_script([pull(50, "Closes #30\nCloses #31\nCloses #99\nCloses #12")],
                        {30: other_pr, 31: long_closed, 12: ticket("in-progress")})
        self.assert_ran_clean()
        self.assertEqual(self.issue(30), other_pr)
        self.assertEqual(self.issue(31), long_closed)
        self.assertEqual(self.issue(12)["state"], "closed")
        self.assertIn("#50: closed #12", self.summary)
        self.assertIn("#30 (a pull request)", self.summary)
        self.assertIn("#31 (already closed)", self.summary)
        self.assertIn("#99 (not found)", self.summary)

    def test_an_issue_without_the_label_is_closed_without_asking_to_remove_it(self):
        self.run_script([pull(50, "Closes #12")], {12: ticket("bug")})
        self.assert_ran_clean()
        self.assertEqual(self.issue(12)["state"], "closed")
        self.assertEqual([c for c in self.writes() if "DELETE" in c], [])

    def test_a_refused_close_does_not_fail_the_run_or_stop_the_next_merge(self):
        state = self.run_script(
            [pull(50, "Closes #12\nCloses #13"), pull(51, "Closes #14")],
            {12: ticket("in-progress"), 13: ticket("in-progress"), 14: ticket("in-progress")},
            forbidden=[12])
        self.assert_ran_clean()
        self.assertTrue(state["prs"][0]["merged"])
        self.assertTrue(state["prs"][1]["merged"])
        self.assertEqual(self.issue(12), ticket("in-progress"))
        self.assertEqual(self.issue(13)["state"], "closed")
        self.assertEqual(self.issue(14)["state"], "closed")
        self.assertIn("#12 (close failed: gh: Resource not accessible by integration (HTTP 403))",
                      self.summary)

    def test_a_number_too_long_to_read_does_not_fail_the_run_or_stop_the_next_merge(self):
        # Python refuses to turn more than 4300 digits into an int, and a PR
        # body may hold 65536 characters.
        state = self.run_script(
            [pull(50, "Closes #" + "9" * 5000 + "\nCloses #12"), pull(51, "Closes #14")],
            {12: ticket("in-progress"), 14: ticket("in-progress")})
        self.assert_ran_clean()
        self.assertTrue(state["prs"][1]["merged"])
        self.assertEqual(self.issue(12)["state"], "closed")
        self.assertEqual(self.issue(14)["state"], "closed")

    def test_look_alike_letters_and_digits_name_nothing(self):
        # GitHub reads neither as a closing keyword with a number: a long s in
        # the keyword, Arabic-Indic digits for 12.
        self.run_script([pull(50, "clo\u017fes #12\nCloses #\u0661\u0662")],
                        {12: ticket("in-progress")})
        self.assert_ran_clean()
        self.assertEqual(self.issue(12), ticket("in-progress"))
        self.assertEqual(self.writes(), [])

    def test_nothing_is_closed_in_shadow_mode(self):
        state = self.run_script([pull(50, "Closes #12")], {12: ticket("in-progress")},
                                enabled=False)
        self.assert_ran_clean()
        self.assertIn({"name": "would-auto-merge"}, state["prs"][0]["labels"])
        self.assertEqual(self.issue(12), ticket("in-progress"))
        self.assertEqual(self.writes(), [])

    def test_nothing_is_closed_for_a_pull_request_that_is_waiting(self):
        waiting = pull(50, "Closes #12", checks=[{"name": "checks", "state": "FAILURE"}])
        state = self.run_script([waiting], {12: ticket("in-progress")})
        self.assert_ran_clean()
        self.assertNotIn("merged", state["prs"][0])
        self.assertEqual(self.issue(12), ticket("in-progress"))
        self.assertEqual(self.writes(), [])

    def test_nothing_is_closed_when_the_merge_was_accepted_but_did_not_happen(self):
        self.run_script([pull(50, "Closes #12", merge="queues")], {12: ticket("in-progress")})
        self.assert_ran_clean()
        self.assertEqual(self.issue(12), ticket("in-progress"))
        self.assertEqual(self.writes(), [])
        self.assertIn("#50: not merged yet, nothing closed", self.summary)

    def test_nothing_is_closed_when_the_merge_fails(self):
        self.run_script([pull(50, "Closes #12", merge="fails")], {12: ticket("in-progress")})
        self.assertEqual(self.issue(12), ticket("in-progress"))
        self.assertEqual(self.writes(), [])

    def test_a_docs_only_pull_request_merges_without_a_final_review(self):
        docs = [changed("public/docs/how-to-play.html"), changed("docs/adr/0004-x.md", "added")]
        state = self.run_script([pull(7, "wording", comments=[], files=docs, changedFiles=2)], {})
        self.assert_ran_clean()
        self.assertTrue(state["prs"][0].get("merged"))
        self.assertIn("docs only", self.summary)

    def test_anything_but_adding_or_editing_docs_still_needs_a_final_review(self):
        for files in ([changed("public/docs/how-to-play.html"), changed("src/client/help.ts")],
                      [changed("GLOSSARY.md")],
                      [changed("docs/retros/spec-99-x.md", "added")],
                      [changed("public/docs/shots/deep/page.html")],
                      [changed("docs/adr/0004-x.md", "renamed",
                               previous_filename="src/sim/foo.test.ts")],
                      [changed("docs/adr/0003-x.md", "removed")],
                      []):
            with self.subTest(files=files):
                state = self.run_script(
                    [pull(7, "wording", comments=[], files=files, changedFiles=len(files))], {})
                self.assert_ran_clean()
                self.assertFalse(state["prs"][0].get("merged"))
                self.assertIn("no final review since the last commit", self.summary)

    def test_more_files_than_one_page_is_not_docs_only(self):
        docs = [changed(f"docs/adr/{i:04}-x.md", "added") for i in range(100)]
        state = self.run_script([pull(7, "many", comments=[], changedFiles=101,
                                      files=docs + [changed("src/sim/tuning.ts")])], {})
        self.assert_ran_clean()
        self.assertFalse(state["prs"][0].get("merged"))

    def test_a_one_way_review_holds_a_docs_only_pull_request_before_and_after_a_commit(self):
        for said_at in ("2026-12-01T11:00:00Z", "2026-12-01T09:00:00Z"):  # the commit is at 10:00
            with self.subTest(said_at=said_at):
                review = [{"author": {"login": HUMAN}, "body": "door-review: one-way",
                           "createdAt": said_at}]
                state = self.run_script([pull(7, "wording", comments=review, changedFiles=1,
                                              files=[changed("docs/adr/0004-x.md")])], {})
                self.assert_ran_clean()
                self.assertFalse(state["prs"][0].get("merged"))
                self.assertIn("says one-way", self.summary)

    def test_an_old_two_way_review_does_not_stand_in_for_a_fresh_one(self):
        review = [{"author": {"login": HUMAN}, "body": "door-review: two-way",
                   "createdAt": "2026-12-01T09:00:00Z"}]
        state = self.run_script([pull(7, "rules", comments=review)], {})
        self.assert_ran_clean()
        self.assertFalse(state["prs"][0].get("merged"))
        self.assertIn("no final review since the last commit", self.summary)

    def test_the_workflow_token_may_write_issues(self):
        workflow = yaml.safe_load((ROOT / ".github/workflows/auto-merge.yaml").read_text())
        self.assertEqual(workflow["permissions"].get("issues"), "write")


if __name__ == "__main__":
    unittest.main()
