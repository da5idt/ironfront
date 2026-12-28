#!/usr/bin/env python3
"""Merge open two-way-door PRs that every gate agrees on.

Gates: label two-way-door, PR body Door two-way, a `door-review: two-way` comment
from cfg.human newer than the last commit, all checks green, inside the merge
window, not frozen. Shadow mode (AUTO_MERGE_ENABLED != true) labels instead.
A PR that only adds or edits files under cfg.review_exempt_paths needs no review
comment, but a one-way review of any age still holds it.

After a merge it closes the issues the PR body names with a closing keyword and
takes `in-progress` off them: GitHub does not do that for a merge made with the
Actions token.
"""
import datetime
import json
import os
import re
import subprocess
from zoneinfo import ZoneInfo

import yaml

cfg = yaml.safe_load(open(".github/aihero.yaml"))
repo = os.environ["GITHUB_REPOSITORY"]
ENABLED = os.environ.get("ENABLED") == "true"
# GitHub's nine closing keywords, each right before its own number: in
# "Closes #12, #13" GitHub closes only #12, and so does this. ASCII only, or a
# long s and other scripts' digits would match; at most 10 digits, since int()
# raises on a number of more than 4300.
CLOSING = re.compile(r"\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?):?[ \t]+#(\d{1,10})\b",
                     re.I | re.A)


def gh(*args):
    return subprocess.run(["gh", *args, "--repo", repo], capture_output=True,
                          text=True, check=True).stdout


def api(*args):
    # `gh api` takes no --repo, so the repo is in the path
    path = f"repos/{repo}/{args[-1]}"
    return json.loads(subprocess.run(["gh", "api", *args[:-1], path], capture_output=True,
                                     text=True, check=True).stdout)


def gh_error(exc):
    lines = (exc.stderr or "").strip().splitlines()
    return lines[-1] if lines else f"gh exit {exc.returncode}"


def close_issue(n):
    """Close issue n as completed. Returns None, or why it was left alone."""
    try:
        issue = api(f"issues/{n}")
    except subprocess.CalledProcessError as exc:
        return "not found" if "HTTP 404" in (exc.stderr or "") else f"read failed: {gh_error(exc)}"
    if "pull_request" in issue:  # the issues API would close the pull request
        return "a pull request"
    if issue["state"] != "open":
        return "already closed"
    try:
        api("-X", "PATCH", "-f", "state=closed", "-f", "state_reason=completed", f"issues/{n}")
    except subprocess.CalledProcessError as exc:
        return f"close failed: {gh_error(exc)}"
    if any(l["name"] == "in-progress" for l in issue["labels"]):  # removing an absent label is a 404
        try:
            api("-X", "DELETE", f"issues/{n}/labels/in-progress")
        except subprocess.CalledProcessError as exc:
            return f"closed, but in-progress stays: {gh_error(exc)}"
    return None


def close_named(n, body):
    """After PR n merged: close what its body names. Never raises: the merge is done."""
    try:
        named = list(dict.fromkeys(int(m) for m in CLOSING.findall(body or "")))
        if not named:
            return
        if not api(f"pulls/{n}")["merged"]:  # a merge queue accepts the merge and does it later
            summary(f"#{n}: not merged yet, nothing closed")
            return
        closed, skipped = [], []
        for issue in named:
            why = close_issue(issue)
            if why:
                skipped.append(f"#{issue} ({why})")
            else:
                closed.append(f"#{issue}")
    except Exception as exc:
        summary(f"#{n}: closing its issues failed ({exc})")
        return
    parts = ([f"closed {', '.join(closed)}"] if closed else []) + \
            ([f"skipped {', '.join(skipped)}"] if skipped else [])
    summary(f"#{n}: {'; '.join(parts)}")


def summary(line):
    print(line)
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as fh:
            fh.write(line + "\n")


def docs_only(n, changed):
    """True when PR n only adds or edits files under review_exempt_paths."""
    exempt = cfg.get("review_exempt_paths") or []
    if not exempt or not 0 < changed <= 100:  # one page of files is all that is read
        return False
    try:
        files = api(f"pulls/{n}/files?per_page=100")
    except subprocess.CalledProcessError:
        return False
    # A rename or a removal takes a file away from where it was, so neither is docs only.
    return len(files) == changed and all(
        f["status"] in ("added", "modified") and any(re.search(pat, f["filename"]) for pat in exempt)
        for f in files)


def frozen():
    if os.environ.get("MERGE_FREEZE") == "true":
        return "MERGE_FREEZE is on"
    cmd = cfg.get("freeze_command")
    if not cmd:
        return None
    try:  # fail closed
        rc = subprocess.run(cmd, shell=True, timeout=60).returncode
    except Exception as exc:
        return f"freeze check failed: {exc}"
    return f"freeze check exit {rc}" if rc else None


now = datetime.datetime.now(ZoneInfo(cfg["timezone"]))
start, end = cfg.get("merge_window", [0, 24])
freeze = frozen()

prs = json.loads(gh("pr", "list", "--state", "open", "--label", "two-way-door",
                    "--json", "number,body,isDraft,commits,comments,labels,changedFiles"))
for pr in prs:
    n, blockers = pr["number"], []
    if pr["isDraft"]:
        blockers.append("draft")
    if any(l["name"] == "one-way-door" for l in pr["labels"]):
        blockers.append("one-way-door label")
    if "**door:** two-way" not in (pr["body"] or "").lower():
        blockers.append("PR body is not Door: two-way")
    last_commit = max(c["committedDate"] for c in pr["commits"])
    said = [c for c in pr["comments"] if c["author"]["login"] == cfg["human"]
            and "door-review:" in c["body"]]
    reviews = [c for c in said if c["createdAt"] > last_commit]
    if not reviews:
        # Without a fresh review, the last thing a reviewer said stands: a push
        # after "one-way" must not release a docs-only PR.
        if said and "door-review: two-way" not in said[-1]["body"]:
            blockers.append("last final review says one-way, none since the last commit")
        elif not docs_only(n, pr["changedFiles"]):
            blockers.append("no final review since the last commit")
    elif "door-review: two-way" not in reviews[-1]["body"]:
        blockers.append("final review says one-way")
    # gh exits non-zero while checks are pending or failing, so don't use gh()
    out = subprocess.run(["gh", "pr", "checks", str(n), "--repo", repo, "--json", "name,state"],
                         capture_output=True, text=True).stdout
    checks = json.loads(out or "[]")
    if not checks or any(c["state"] not in ("SUCCESS", "SKIPPED") for c in checks):
        blockers.append("checks not all green")
    if not start <= now.hour < end:
        blockers.append(f"outside merge window ({now:%H:%M})")
    if freeze:
        blockers.append(freeze)

    if blockers:
        summary(f"#{n}: waiting ({'; '.join(blockers)})")
    elif ENABLED:
        gh("pr", "merge", str(n), f"--{cfg.get('merge_method', 'squash')}", "--delete-branch")
        summary(f"#{n}: merged (two-way door{'' if reviews else ', docs only: no final review needed'})")
        close_named(n, pr["body"])
    else:
        gh("pr", "edit", str(n), "--add-label", "would-auto-merge")
        summary(f"#{n}: shadow mode, would have merged")
