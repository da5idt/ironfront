"""check_house_rules.py against small throwaway trees, plus the real repo."""
import importlib.util
import pathlib
import subprocess
import sys
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent
SCRIPT = ROOT / "tools/check_house_rules.py"

# A small glossary in the real one's layout: a term in bold, its meaning, its Avoid line.
GLOSSARY = """# Ironfront

**Vehicle Factory**:
The Building that trains Vehicles.
_Avoid_: War factory, factory

**Power Plant**:
A Building that supplies power.
_Avoid_: Generator, reactor, power station

**Drive**:
What a Troop Carrier is on from when it sets off until it stands again.
_Avoid_: Trip, journey, leg, run

**Tend**:
A Command that sends support Units to restore health.
_Avoid_: Assist, support (as a Command), treat, fix

**Power**:
What Buildings draw.
_Avoid_: Energy, capacity (for supply), load or usage (for draw)

**Rifleman**:
The basic Infantry Unit.
_Avoid_: Soldier, trooper; "infantry" for this one kind (Infantry is the whole class)

**Infantry**:
Units on foot.
_Avoid_: Foot soldiers

**Tend back-off**:
The wait after a support Unit found no way to a target.
_Avoid_: Cooldown, blacklist

**Leave-alone time**:
The Computer Opponent's own wait.
_Avoid_: Tend back-off (for this wait), retry timer
"""


def check(root):
    return subprocess.run([sys.executable, SCRIPT, root], capture_output=True, text=True)


def script_module():
    spec = importlib.util.spec_from_file_location("check_house_rules", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class Trees(unittest.TestCase):
    def tree(self, files):
        d = pathlib.Path(tempfile.mkdtemp())
        for folder in ("src/sim", "src/opponent", "src/game"):
            (d / folder).mkdir(parents=True)
        files = {"GLOSSARY.md": GLOSSARY, **files}
        for name, text in files.items():
            (d / name).parent.mkdir(parents=True, exist_ok=True)
            (d / name).write_text(text)
        return d


class HouseRules(Trees):
    def test_this_repo_passes(self):
        r = check(ROOT)
        self.assertEqual(r.returncode, 0, r.stdout)

    def test_real_randomness_in_the_simulation_fails(self):
        r = check(self.tree({"src/sim/combat.ts": "const roll = Math.random();\n"}))
        self.assertEqual(r.returncode, 1)
        self.assertIn("::error file=src/sim/combat.ts,line=1::", r.stdout)

    def test_the_clock_in_the_opponent_fails(self):
        r = check(self.tree({"src/opponent/think.ts": "\n\nconst t = Date.now();\n"}))
        self.assertEqual(r.returncode, 1)
        self.assertIn("line=3", r.stdout)

    def test_the_dom_in_a_map_fails(self):
        r = check(self.tree({"src/game/maps/a.ts": "window.alert('x');\n"}))
        self.assertEqual(r.returncode, 1)

    def test_a_missing_folder_fails(self):
        r = check(tempfile.mkdtemp())
        self.assertEqual(r.returncode, 1)
        self.assertIn("src/sim", r.stdout)

    def test_naming_a_rule_in_a_comment_passes(self):
        r = check(self.tree({"src/sim/rng.ts": "// never call Math.random\n/* nor\n Date.now() */\nexport const x = 1;\n"}))
        self.assertEqual(r.returncode, 0, r.stdout)

    def test_tests_and_the_client_are_left_alone(self):
        r = check(self.tree({
            "src/sim/a.test.ts": "const t = Date.now();\n",
            "src/client/main.ts": "const t = performance.now();\n",
        }))
        self.assertEqual(r.returncode, 0, r.stdout)


class AvoidWords(Trees):
    """Words GLOSSARY.md lists under _Avoid_, used under src/."""

    def test_an_avoid_word_fails_with_file_line_and_word(self):
        r = check(self.tree({"src/client/panel.ts": "\n// the factory makes Tanks\n"}))
        self.assertEqual(r.returncode, 1, r.stdout)
        self.assertIn('::error file=src/client/panel.ts,line=2::src/client/panel.ts:2 uses "factory"', r.stdout)
        self.assertIn("Vehicle Factory", r.stdout)  # the term to use instead
        self.assertIn("house rules: 1 breach(es)", r.stdout)

    def test_it_is_found_in_identifiers_text_and_tests_alike(self):
        r = check(self.tree({
            "src/sim/a.ts": "const tankFactory = 1;\n",
            "src/sim/b.ts": "const FACTORY_COST = 1;\n",
            "src/client/c.ts": 'const label = "Factories";\n',
            "src/sim/d.test.ts": 'it("builds a factory", () => {});\n',
        }))
        self.assertEqual(r.returncode, 1)
        for name in ("src/sim/a.ts", "src/sim/b.ts", "src/client/c.ts", "src/sim/d.test.ts"):
            self.assertIn(f"::error file={name},line=1::", r.stdout)

    def test_an_avoid_word_of_several_words_fails_however_it_is_joined(self):
        r = check(self.tree({"src/client/a.ts": "const powerStation = 1;\n// a power-station\nconst RETRY_TIMER = 2;\n"}))
        self.assertEqual(r.returncode, 1)
        self.assertIn('line=1::src/client/a.ts:1 uses "power station"', r.stdout)
        self.assertIn("line=2::", r.stdout)
        self.assertIn('line=3::src/client/a.ts:3 uses "retry timer"', r.stdout)

    def test_a_digit_beside_an_avoid_word_does_not_hide_it(self):
        r = check(self.tree({"src/sim/a.ts": "const factory2 = 1;\nconst b = generator_1;\nconst mk2Reactors = 3;\n"}))
        self.assertEqual(r.returncode, 1, r.stdout)
        self.assertIn('line=1::src/sim/a.ts:1 uses "factory"', r.stdout)
        self.assertIn('line=2::src/sim/a.ts:2 uses "generator"', r.stdout)
        self.assertIn('line=3::src/sim/a.ts:3 uses "reactor"', r.stdout)

    def test_a_bare_word_beside_its_own_term_still_fails(self):
        r = check(self.tree({"src/sim/a.ts": "// the Vehicle Factory stands beside a factory\n"}))
        self.assertEqual(r.returncode, 1, r.stdout)
        self.assertIn('line=1::src/sim/a.ts:1 uses "factory"', r.stdout)

    def test_odd_files_do_not_stop_the_check(self):
        # Letters that match an ASCII one only when case is ignored (the long s, the dotless i),
        # bytes that are not UTF-8, and a very long line.
        d = self.tree({
            "src/client/a.ts": "// ba\u017fe, u\u017fage, tr\u0131p\n",
            "src/client/long.ts": "aB" * 200_000 + " vehicle" * 50_000 + "\n",
        })
        (d / "src/client/sprite.bin").write_bytes(b"factory \xff\xfe\x00")
        r = check(d)
        self.assertEqual(r.stderr, "")
        self.assertEqual(r.returncode, 0, r.stdout)

    def test_a_word_inside_its_own_term_passes(self):
        r = check(self.tree({
            "src/sim/a.ts": (
                "// The Vehicle Factory, two Vehicle Factories, a vehicle-factory.\n"
                "const vehicleFactory = VEHICLE_FACTORY;\n"
                "const vehicleFactories = [vehicleFactory];\n"
            ),
        }))
        self.assertEqual(r.returncode, 0, r.stdout)

    def test_the_words_come_from_the_glossary_and_from_nowhere_else(self):
        files = {"src/client/a.ts": "const zeppelin = 1; // beside the factory\n"}
        with_it = check(self.tree({**files, "GLOSSARY.md": "**Raider**:\nA fast Vehicle.\n_Avoid_: Zeppelin, jeep\n"}))
        self.assertEqual(with_it.returncode, 1)
        self.assertIn('uses "zeppelin"', with_it.stdout)
        # "factory" is not in that glossary, so it is no breach there.
        self.assertIn("house rules: 1 breach(es)", with_it.stdout)

    def test_a_note_in_brackets_is_not_a_word_and_or_parts_two(self):
        clean = check(self.tree({"src/client/a.ts": "// as a Command, for supply, for draw, for this one kind\n"}))
        self.assertEqual(clean.returncode, 0, clean.stdout)
        r = check(self.tree({"src/client/a.ts": "const usage = 1;\nconst trooper = 2;\n"}))
        self.assertIn('line=1::src/client/a.ts:1 uses "usage"', r.stdout)
        self.assertIn('line=2::src/client/a.ts:2 uses "trooper"', r.stdout)

    def test_a_glossary_term_listed_under_avoid_for_another_meaning_is_not_checked(self):
        # "infantry" (for a Rifleman) and "Tend back-off" (for the Leave-alone time) are terms themselves:
        # a script cannot tell which meaning a use has.
        r = check(self.tree({"src/sim/a.ts": "// Infantry on foot; the Tend back-off is over\nconst tendBackOff = 1;\n"}))
        self.assertEqual(r.returncode, 0, r.stdout)

    def test_a_whole_word_on_the_allow_list_passes(self):
        # "run" is everyday English that the glossary rules out only as a name for a Drive.
        r = check(self.tree({"src/sim/a.ts": "function run() {}\n// runs every Tick\n"}))
        self.assertEqual(r.returncode, 0, r.stdout)

    def test_a_single_use_on_the_allow_list_passes_only_in_its_file(self):
        line = "// Advances the generator.\n"
        allowed = check(self.tree({"src/sim/rng.ts": line}))
        self.assertEqual(allowed.returncode, 0, allowed.stdout)
        elsewhere = check(self.tree({"src/sim/power.ts": line}))
        self.assertEqual(elsewhere.returncode, 1)
        self.assertIn('::error file=src/sim/power.ts,line=1::src/sim/power.ts:1 uses "generator"', elsewhere.stdout)

    def test_a_word_used_honestly_in_one_file_is_not_let_through_everywhere(self):
        # "leg" is a figure's leg in the Unit art and nowhere else; as a name for a Drive it is a breach.
        art = check(self.tree({"src/client/art/unitArt.ts": "function paintLegs() {}\n"}))
        self.assertEqual(art.returncode, 0, art.stdout)
        r = check(self.tree({"src/opponent/carrier.ts": "// the first leg of the way there\n"}))
        self.assertEqual(r.returncode, 1, r.stdout)
        self.assertIn('line=1::src/opponent/carrier.ts:1 uses "leg"', r.stdout)

    def test_a_missing_glossary_or_one_with_no_avoid_words_fails(self):
        d = self.tree({})
        (d / "GLOSSARY.md").unlink()
        r = check(d)
        self.assertEqual(r.returncode, 1)
        self.assertIn("GLOSSARY.md", r.stdout)
        r = check(self.tree({"GLOSSARY.md": "# Ironfront\n\n**Match**:\nOne game.\n"}))
        self.assertEqual(r.returncode, 1)
        self.assertIn("GLOSSARY.md", r.stdout)

    def test_every_allow_list_entry_has_a_reason_and_is_used_in_this_repo(self):
        rules = script_module()
        for word, reason in rules.EVERYDAY_WORDS.items():
            self.assertGreater(len(reason.strip()), 10, word)
        for (path, word), reason in rules.SINGLE_USES.items():
            self.assertGreater(len(reason.strip()), 10, f"{path} {word}")
        # An entry that lets nothing through is a hole waiting for a misuse: take it out.
        self.assertEqual(rules.unused_allowances(ROOT), [])

    def test_this_repos_glossary_gives_every_avoid_word(self):
        words = script_module().avoid_words((ROOT / "GLOSSARY.md").read_text())
        for word in ("factory", "war factory", "cooldown", "usage", "load", "a-move", "pick-up mode", "anti-tank infantry"):
            self.assertIn(word, words)
        for not_a_word in ("infantry", "tend back-off", "as a command", "alone"):
            self.assertNotIn(not_a_word, words)


if __name__ == "__main__":
    unittest.main()
