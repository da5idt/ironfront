#!/usr/bin/env python3
"""A stand-in for the `gh` CLI, for tests of tools/auto_merge.py.

It keeps one repo in the JSON file named by FAKE_GH_STATE and appends every call
to its "calls" list. It answers only the calls below and exits 2 on anything
else, so a test fails loudly when the script starts calling something new.

Where each answer was copied from:
- `gh api` shapes, the 404 text and exit code 1, and "unknown flag: --repo" on
  `gh api`: read from gh 2.89.0 against this repo on 2026-12-22 (GET
  issues/99999, issues/88, issues/106, issues/111, pulls/106, pulls/111).
- An issue number that is a pull request answers on `issues/<n>` with a
  `pull_request` field, and a PATCH there closes the pull request:
  https://docs.github.com/rest/issues/issues#update-an-issue
- Removing a label the issue does not have is a 404 "Label does not exist":
  https://docs.github.com/rest/issues/labels#remove-a-label-from-an-issue
- A token without `issues: write` gets 403 "Resource not accessible by
  integration": https://docs.github.com/rest/issues/issues#update-an-issue
- `gh pr merge` on a branch with a merge queue exits 0 and leaves the pull
  request open: cli/cli pkg/cmd/pr/merge/merge.go.
- `pulls/<n>/files?per_page=100` answers with at most 100 entries a page, each
  with `filename` and `status` (added, modified, removed, renamed, ...) and, for
  a rename, `previous_filename`; a rename is one entry under its new name:
  https://docs.github.com/rest/pulls/pulls#list-pull-requests-files and read
  from gh against pulls/123/files of this repo on 2026-12-27. `changedFiles` on
  `gh pr list --json` is the whole count: `gh help pr list` (JSON FIELDS).
- `gh pr checks` exits 8 while a check is pending and 1 when one failed:
  `gh help pr checks`.
"""
import json
import os
import sys

STATE_PATH = os.environ["FAKE_GH_STATE"]
with open(STATE_PATH) as fh:
    state = json.load(fh)


def finish(out="", err="", code=0):
    with open(STATE_PATH, "w") as fh:
        json.dump(state, fh)
    sys.stdout.write(out)
    sys.stderr.write(err)
    sys.exit(code)


def http_error(status, message, doc):
    body = {"message": message, "documentation_url": f"https://docs.github.com/rest/{doc}",
            "status": str(status)}
    finish(json.dumps(body), f"gh: {message} (HTTP {status})\n", 1)


def issue_json(n, issue):
    out = {"number": n, "state": issue["state"], "state_reason": issue.get("state_reason"),
           "labels": [{"name": name} for name in issue.get("labels", [])]}
    if issue.get("pull_request"):
        out["pull_request"] = {"url": f"https://api.github.com/repos/{state['repo']}/pulls/{n}"}
    return out


def api(args):
    method, fields, path = "GET", {}, None
    it = iter(args)
    for arg in it:
        if arg in ("-X", "--method"):
            method = next(it)
        elif arg in ("-f", "--raw-field"):
            key, _, value = next(it).partition("=")
            fields[key] = value
        elif arg.startswith("-"):
            finish(err=f"unknown flag: {arg}\n\nUsage:  gh api <endpoint> [flags]\n", code=1)
        else:
            path = arg
    prefix = f"repos/{state['repo']}/"
    if not path or not path.startswith(prefix):
        finish(err=f"fake gh: unhandled api path {path}\n", code=2)
    path, _, query = path.partition("?")
    parts = path[len(prefix):].split("/")

    if parts[0] == "pulls" and len(parts) == 3 and parts[2] == "files" and method == "GET":
        pr = next((p for p in state["prs"] if str(p["number"]) == parts[1]), None)
        if pr is None:
            http_error(404, "Not Found", "pulls/pulls#list-pull-requests-files")
        params = dict(pair.split("=") for pair in query.split("&") if pair)
        per_page = min(int(params.get("per_page", 30)), 100)
        finish(json.dumps(pr["files"][:per_page]))

    if parts[0] == "pulls" and len(parts) == 2 and method == "GET":
        pr = next((p for p in state["prs"] if str(p["number"]) == parts[1]), None)
        if pr is None:
            http_error(404, "Not Found", "pulls/pulls#get-a-pull-request")
        merged = bool(pr.get("merged"))
        finish(json.dumps({"number": pr["number"], "state": "closed" if merged else "open",
                           "merged": merged}))

    if parts[0] == "issues" and len(parts) >= 2:
        n = parts[1]
        issue = state["issues"].get(n)
        if issue is None:
            http_error(404, "Not Found", "issues/issues#get-an-issue")
        if len(parts) == 2 and method == "GET":
            finish(json.dumps(issue_json(int(n), issue)))
        if len(parts) == 2 and method == "PATCH":
            if int(n) in state.get("forbidden", []):
                http_error(403, "Resource not accessible by integration",
                           "issues/issues#update-an-issue")
            issue.update(fields)
            finish(json.dumps(issue_json(int(n), issue)))
        if len(parts) == 4 and parts[2] == "labels" and method == "DELETE":
            if parts[3] not in issue.get("labels", []):
                http_error(404, "Label does not exist", "issues/labels#remove-a-label-from-an-issue")
            issue["labels"].remove(parts[3])
            finish(json.dumps([{"name": name} for name in issue["labels"]]))
    finish(err=f"fake gh: unhandled api call {method} {path}\n", code=2)


def pr_command(args):
    if "--repo" not in args or args[args.index("--repo") + 1] != state["repo"]:
        finish(err="fake gh: pr commands are expected with --repo\n", code=2)
    i = args.index("--repo")
    args = args[:i] + args[i + 2:]
    sub, rest = args[0], args[1:]
    if sub == "list":
        fields = rest[rest.index("--json") + 1].split(",")
        label = rest[rest.index("--label") + 1]
        rows = [{f: p[f] for f in fields} for p in state["prs"]
                if not p.get("merged") and any(l["name"] == label for l in p["labels"])]
        finish(json.dumps(rows))
    pr = next((p for p in state["prs"] if str(p["number"]) == rest[0]), None)
    if pr is None:
        finish(err="fake gh: no such pull request\n", code=1)
    if sub == "checks":
        states = {c["state"] for c in pr["checks"]}
        code = 8 if "PENDING" in states else 1 if states - {"SUCCESS", "SKIPPED"} else 0
        finish(json.dumps(pr["checks"]), code=code)
    if sub == "merge":
        if pr.get("merge") == "fails":
            finish(err="X Pull request is not mergeable\n", code=1)
        if pr.get("merge") == "queues":
            finish(err=f"! Pull request #{pr['number']} has been added to the merge queue\n")
        pr["merged"] = True
        finish()
    if sub == "edit":
        pr["labels"].append({"name": rest[rest.index("--add-label") + 1]})
        finish()
    finish(err=f"fake gh: unhandled pr {sub}\n", code=2)


argv = sys.argv[1:]
state.setdefault("calls", []).append(argv)
if argv[:1] == ["api"]:
    api(argv[1:])
if argv[:1] == ["pr"]:
    pr_command(argv[1:])
finish(err=f"fake gh: unhandled {argv}\n", code=2)
