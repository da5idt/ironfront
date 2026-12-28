#!/usr/bin/env bash
# The whole gate, in one place: CI runs this on every pull request and a worker
# runs it before reporting, so the two cannot drift apart. Needs `npm ci` and
# Python with pyyaml. Run it as `npm run check`.
set -euo pipefail
cd "$(dirname "$0")/.."

step() { printf '\n== %s\n' "$1"; }

# On CI, copy what an agent must read into the run summary as well as the log.
noted() {
  if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
    "$@" 2>&1 | tee -a "$GITHUB_STEP_SUMMARY"
  else
    "$@"
  fi
}

step "door and docs scripts compile"
python3 -m py_compile tools/door_gate.py tools/auto_merge.py tools/check_house_rules.py scripts/architecture-map/build.py

step "house rules (ADR 0002 and the glossary's Avoid words)"
noted python3 tools/check_house_rules.py

step "tests of the scripts in tools/ and of the docs site"
noted python3 -m unittest discover -s tests -v

step "typecheck"
npm run typecheck

step "game tests"
npm test

step "build"
npm run build

step "generated docs pages still build"
npm run docs:generate

printf '\nAll checks passed.\n'
