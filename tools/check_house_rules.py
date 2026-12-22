#!/usr/bin/env python3
"""House rules a script can check. Run by the `checks` job.

ADR 0002: the Simulation and everything that decides a Match (the Computer
Opponent, the Maps) may not read the clock, real randomness or the DOM, or the
same Map, seed and Commands stop giving the same Match.

Comments are blanked by pattern, not by parsing: code after `//` inside a string
on the same line, or after `/*` inside a template literal, is not checked.

CODING_STANDARDS.md, Words: a word GLOSSARY.md lists under _Avoid_ is not used
under src/, in code, comments, tests or on-screen text. The words are read from
the glossary on every run. A script cannot tell meanings apart, so the allow
lists below name the honest uses, each with its reason.

Usage: check_house_rules.py [repo-root]. Exits 1 and prints ::error lines on a breach.
"""
import collections
import pathlib
import re
import sys

DETERMINISTIC_DIRS = ["src/sim", "src/opponent", "src/game"]
BANNED = {
    "real randomness": r"\bMath\.random\b|\bcrypto\.",
    "the clock": r"\bDate\b|\bperformance\.|\bsetTimeout\b|\bsetInterval\b|\brequestAnimationFrame\b",
    "the DOM": r"\bwindow\.|\bdocument\.|\bnavigator\.|\blocalStorage\b",
}
BLOCK_COMMENT = re.compile(r"/\*.*?\*/", re.DOTALL)
LINE_COMMENT = re.compile(r"//.*")


def code_lines(text):
    """Source lines with comments blanked, so a rule may be named in a comment."""
    text = BLOCK_COMMENT.sub(lambda m: "\n" * m.group().count("\n"), text)
    return [LINE_COMMENT.sub("", line) for line in text.splitlines()]


def breaches(root):
    found = []
    for d in DETERMINISTIC_DIRS:
        if not (root / d).is_dir():  # a renamed folder or wrong root must not pass silently
            found.append((pathlib.PurePath(d), 0, "nothing: the folder is missing"))
            continue
        for path in sorted((root / d).rglob("*.ts")):
            if path.name.endswith(".test.ts"):
                continue
            for n, line in enumerate(code_lines(path.read_text()), 1):
                for what, pattern in BANNED.items():
                    if re.search(pattern, line):
                        found.append((path.relative_to(root), n, what))
    return found


# Avoid words that are everyday English here: GLOSSARY.md rules each out for one
# meaning only, and the code uses it for another. The whole word passes, in any
# file. Word (lower case): what it honestly means in this code.
EVERYDAY_WORDS = {
    "run": "the verb, and the tests' run(); ruled out only as a name for a Drive",
    "frame": "a sprite or animation frame; ruled out only as a name for a Tick",
    "base": "a Player's Buildings together, as the glossary's own first line says; ruled out only as a name for the HQ",
    "side": "the side panel, a side of a Cell or footprint; ruled out only as a name for a Player",
    "group": "Units sent together; ruled out only as a name for a Build tab",
    "order": "sequence, the build order, a Unit's standing order in the Simulation's state; ruled out only as a name for a Command",
    "enemy": "the other Player's Units and Buildings; ruled out only as a name for the Computer Opponent",
    "round": "Math.round, a round shape, a round fired; ruled out only as a name for a Match",
    "action": "KeyAction, PanelAction, MixerAction: what a key or button does; ruled out only as a name for a Command",
    "army": "the Opponent's Units together, as the glossary's Computer Opponent entry uses it; ruled out only as a name for a Player",
    "level": "fill level, volume level; ruled out only as a name for a Match or a Map",
    "turn": "to turn, in turn; ruled out only as a name for a Tick",
    "update": "updateFog, alerts.update; ruled out only as a name for a Tick",
    "game": "the program, game time; ruled out only as a name for a Match",
    "load": "a Harvester's load of Ore, loadSettings; ruled out only for Board, for a Passenger and for what Buildings draw",
    "square": "the shape, a square wave; ruled out only as a name for a Cell",
    "world": "the pixel world of ADR 0003; ruled out only as a name for a Map",
    "cargo": "the glossary says cargo is the Ore a Harvester carries; ruled out only as a name for a Passenger",
    "capacity": "how many a Troop Carrier or how much a Harvester holds; ruled out only for the power a Player's Buildings supply",
    "support": "what the Opponent spends on support, SUPPORT_KINDS, the support module; ruled out only as a name for Tend or for one Support Unit",
    "refund": "the glossary's own word for the Credits that come back; ruled out only as a name for Sell",
    "unlock": "the verb, and the sound engine's unlock(); ruled out only as a noun for a Prerequisite",
    "page": "the browser page; ruled out only as a name for a Build tab",
    "input": "browser input, an audio input; ruled out only as a name for a Command",
}

# Single uses left on purpose: the word passes in that file and nowhere else.
# Keyed by file and word, not by line, so the entry does not drift as the file
# is edited. (file under the repo root, word in lower case): what it means there.
SINGLE_USES = {
    ("src/sim/match.ts", "generator"): "the seeded random generator, not a Power Plant",
    ("src/sim/rng.ts", "generator"): "the seeded random generator, not a Power Plant",
    ("src/opponent/opponent.ts", "generator"): "the seeded random generator, not a Power Plant",
    ("src/client/art/effectArt.ts", "armour"): "the plate a shell goes through, not the Tank",
    ("src/sim/tendLeash.test.ts", "trip"): "to trip the Leash, the verb; not a Drive",
    ("src/client/sfx/mixer.test.ts", "trip"): "settings round-trip through storage; not a Drive",
    ("src/client/main.ts", "manual"): "poking at the game by hand; not the Help screen",
    ("src/client/art/unitArt.ts", "mount"): "the Raider's gun mount; not Board",
    ("src/client/art/unitArt.test.ts", "mount"): "the Raider's gun mount; not Board",
    ("src/client/presentation.ts", "mount"): "a Vehicle's gun mount; not Board",
    ("src/sim/index.ts", "helper"): "a helper module of code; not a Support Unit",
    ("src/sim/testing/setup.ts", "helper"): "a helper function for tests; not a Support Unit",
    ("src/client/art/buildUp.ts", "helper"): "pure helper functions; not a Support Unit",
    ("src/client/buildPanel.ts", "enter"): "to enter placement mode; not Board",
    ("src/client/buildPanel.test.ts", "enter"): "to enter placement mode; not Board",
    ("src/sim/pathfinding.test.ts", "enter"): "what a Cell costs to enter on a route; not Board",
    ("src/sim/medic.test.ts", "treat"): "to treat one Command as another; not Tend",
    ("src/client/selection.test.ts", "treat"): "to treat a wobble as a click; not Tend",
    ("src/client/art/oreArt.test.ts", "treat"): "to treat an amount as full; not Tend",
    ("src/opponent/walls.ts", "treat"): "how the Opponent treats Walls; not Tend",
    ("src/client/art/unitArt.ts", "leg"): "a figure's legs in the Unit art; not a Drive",
    ("src/client/art/oreArt.ts", "gold"): "the colour of Ore in the art; not Credits",
    ("src/client/art/oreArt.test.ts", "gold"): "the colour of Ore in the art; not Credits",
    ("src/client/art/buildingArt.ts", "service"): "a roof's service strip of fans and exhausts; not Repair",
    ("src/client/sfx/alertVoice.ts", "service"): "the browser's localService and a remote speech service; not Repair",
    ("src/client/sfx/alertVoice.test.ts", "service"): "the browser's localService and a remote speech service; not Repair",
}

BOLD = re.compile(r"\*\*(.+?)\*\*")
AVOID_LINE = "_Avoid_:"
# What may join the parts of a name: aB (marked with _ by `spelled_out`), a_b, a-b, a b.
JOIN = r"[\s_-]"


def glossary_terms(glossary):
    """Every term GLOSSARY.md sets in bold: its headings and the terms named inside entries."""
    return set(BOLD.findall(glossary))


def avoid_words(glossary):
    """Avoid word (lower case) -> the terms it is listed under, read from the _Avoid_ lines.

    A note in brackets is dropped, `;` parts entries as `,` does, "a or b" is two
    words, and of a quoted word with a note after it only the word is kept. An entry
    that is itself a glossary term ("infantry" for a Rifleman, "Tend back-off" for
    the Leave-alone time) is left out: a script cannot tell which meaning a use has.
    """
    terms = {t.lower() for t in glossary_terms(glossary)}
    words = collections.OrderedDict()
    term = None
    for line in glossary.splitlines():
        heading = re.match(r"\*\*(.+?)\*\*:", line)
        if heading:
            term = heading.group(1)
        if not line.startswith(AVOID_LINE):
            continue
        listed = re.sub(r"\([^)]*\)", "", line[len(AVOID_LINE):])
        for entry in re.split(r"[,;]|\bor\b", listed):
            quoted = re.match(r'\s*"([^"]+)"', entry)
            word = (quoted.group(1) if quoted else entry).strip().lower()
            if word and word not in terms:
                words.setdefault(word, [])
                if term not in words[word]:
                    words[word].append(term)
    return words


def spelled_out(line):
    """The line with aB and ABc marked as a_B and A_Bc, so a name's parts can be matched one by one."""
    line = re.sub(r"(?<=[a-z0-9])(?=[A-Z])", "_", line)
    return re.sub(r"(?<=[A-Z])(?=[A-Z][a-z])", "_", line)


def forms(name, hyphen):
    """A pattern for a word or term of one or more parts, alone or with a plural ending."""
    parts = [f"{hyphen}".join(re.escape(p) for p in part.split("-")) for part in name.split()]
    last = parts[-1]
    plural = f"(?:{last[:-1]}ies|{last}(?:s|es)?)" if last.endswith("y") else f"{last}(?:s|es)?"
    return f"{JOIN}+".join(parts[:-1] + [plural])


def squeezed(text):
    return re.sub(JOIN, "", text).lower()


def avoid_uses(root):
    """Every use under src/ of an Avoid word outside the term it belongs to: (file, line, word, terms)."""
    glossary = (root / "GLOSSARY.md").read_text()
    words = avoid_words(glossary)
    if not words:
        return []
    # A word inside a term of several words is that term, not the word: "factory" in "Vehicle Factory".
    own_terms = sorted((t for t in glossary_terms(glossary) if re.search(r"[\s-]", t)), key=len, reverse=True)
    # ASCII case only: without it "s" also matches the long s and "i" the dotless i, which
    # `squeezed` does not fold back, so the look-up below would not know the word it was handed.
    case = re.IGNORECASE | re.ASCII
    term_re = re.compile("|".join(forms(t, f"{JOIN}*") for t in own_terms) or r"(?!)", case)
    # Longest first, so "wall run" is found as itself and not as "run". A digit beside a word
    # does not make it another word: factory2 is a factory.
    word_re = re.compile(
        r"(?<![A-Za-z])(?:" + "|".join(forms(w, "[_-]?") for w in sorted(words, key=len, reverse=True)) + r")(?![A-Za-z])",
        case,
    )
    by_form = {}
    for word in words:
        s = squeezed(word)
        for form in {s, s + "s", s + "es", s[:-1] + "ies"}:
            by_form.setdefault(form, word)
        by_form[s] = word
    found = []
    for path in sorted(p for p in (root / "src").rglob("*") if p.is_file()):
        try:
            lines = path.read_text(encoding="utf-8").splitlines()
        except UnicodeDecodeError:
            continue
        rel = path.relative_to(root)
        for n, line in enumerate(lines, 1):
            masked = term_re.sub("\0", spelled_out(line))
            for word in sorted({by_form[squeezed(m.group())] for m in word_re.finditer(masked)}):
                found.append((rel, n, word, words[word]))
    return found


def allowed(path, word):
    return word in EVERYDAY_WORDS or (path.as_posix(), word) in SINGLE_USES


def avoid_breaches(root):
    """(file, line, message) for each use of an Avoid word that no allow list lets through."""
    if not (root / "GLOSSARY.md").is_file():  # a moved glossary must not pass silently
        return [(pathlib.PurePath("GLOSSARY.md"), 0, "GLOSSARY.md is missing, so its Avoid words cannot be checked")]
    if not avoid_words((root / "GLOSSARY.md").read_text()):
        return [(pathlib.PurePath("GLOSSARY.md"), 0, "GLOSSARY.md lists no word under _Avoid_: its layout has changed, or the check cannot read it")]
    return [
        (path, n, f'{path}:{n} uses "{word}", which GLOSSARY.md lists under Avoid for {" and ".join(terms)}; '
                  "use the glossary's term, or add the use to the allow list in tools/check_house_rules.py with its reason")
        for path, n, word, terms in avoid_uses(root)
        if not allowed(path, word)
    ]


def unused_allowances(root):
    """Allow-list entries that let nothing through in this tree. tests/test_house_rules.py holds this empty."""
    used_words = set()
    used_singles = set()
    for path, _n, word, _terms in avoid_uses(root):
        used_words.add(word)
        used_singles.add((path.as_posix(), word))
    return [w for w in EVERYDAY_WORDS if w not in used_words] + [k for k in SINGLE_USES if k not in used_singles]


if __name__ == "__main__":
    root = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else ".")
    found = breaches(root)
    for path, n, what in found:
        print(f"::error file={path},line={n}::{path}:{n} reads {what}; ADR 0002 keeps the clock, the DOM and real randomness out of {'/'.join(path.parts[:2])}")
    words = avoid_breaches(root)
    for path, n, message in words:
        print(f"::error file={path},line={n}::{message}")
    print(f"house rules: {len(found) + len(words)} breach(es)")
    sys.exit(1 if found or words else 0)
