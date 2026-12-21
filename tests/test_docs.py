"""The docs site under public/docs: its numbers match the tuning file, its links lead somewhere, and the code map still draws."""
import pathlib
import re
import subprocess
import sys
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent
DOCS = ROOT / "public/docs"
MAP_SCRIPT = ROOT / "scripts/architecture-map/build.py"
# Written by `npm run docs:generate` before each deploy, so they are not in the repo for a link check to find.
GENERATED = {"code-map.html", "reference.html", "changelog.html"}


class Docs(unittest.TestCase):
    def test_every_number_on_the_how_to_play_page_is_the_tuning_files(self):
        tuning = (ROOT / "src/sim/tuning.ts").read_text()
        page = (DOCS / "how-to-play.html").read_text()
        shown = re.findall(r'data-stat="([\w.]+)">([\d,]+)<', page)
        self.assertGreater(len(shown), 10, "the page has lost its data-stat marks")
        for key, value in shown:
            if "." in key:
                kind, field = key.split(".")
                found = re.search(rf"\b{kind}: \{{[^}}]*?\b{field}: (\d+)", tuning)
            else:
                found = re.search(rf"\b{key}: (\d+)", tuning)
            self.assertIsNotNone(found, f"{key} is not in tuning.ts")
            self.assertEqual(int(value.replace(",", "")), int(found.group(1)), f"{key} on the how-to-play page")

    def test_what_needs_what_on_the_how_to_play_page_is_the_prerequisite_table(self):
        source = (ROOT / "src/sim/prerequisites.ts").read_text()
        table = re.search(r"export const PREREQUISITES\b.*?= \{(.*?)\n\};", source, re.S)
        self.assertIsNotNone(table, "the prerequisite table is not where it was in prerequisites.ts")
        in_code = {kind: re.findall(r'"(\w+)"', needs) for kind, needs in re.findall(r"(\w+): \[([^\]]*)\]", table.group(1))}
        self.assertGreater(len(in_code), 0, "no entry was read from the prerequisite table")
        page = (DOCS / "how-to-play.html").read_text()
        on_page = {kind: needs.split(",") for kind, needs in re.findall(r'data-needs="(\w+):([\w,]+)"', page)}
        self.assertEqual(on_page, in_code)
        # The words in each row are held to its mark, so the row cannot say something else than it is checked for.
        name = lambda kind: re.sub(r"(?<!^)([A-Z])", r" \1", kind).title()
        for kind, needs in on_page.items():
            row = re.search(rf'<tr data-needs="{kind}:[^"]*"><td>(.*?)</td><td>(.*?)</td></tr>', page)
            self.assertIn(name(kind), row.group(1))
            self.assertEqual(row.group(2), " and ".join(f"a {name(need)}" for need in needs))

    def test_every_link_between_docs_pages_leads_to_a_page(self):
        pages = sorted(DOCS.glob("*.html")) + [MAP_SCRIPT.parent / "template.html"]
        for page in pages:
            for href in re.findall(r'(?:href|src)="([^"#]+)"', page.read_text()):
                if re.match(r"https?:", href) or href == "../":
                    continue
                self.assertTrue(href in GENERATED or (DOCS / href).is_file(), f"{page.name} links to {href}, which is not there")

    def test_every_page_has_the_same_top_bar(self):
        shell = (ROOT / "scripts/docs/page.mjs").read_text()
        listed = re.findall(r'\["([\w-]+\.html)", "([^"]+)"\]', shell)
        self.assertGreater(len(listed), 4, "page.mjs has lost its PAGES list")
        for page in sorted(DOCS.glob("*.html")) + [MAP_SCRIPT.parent / "template.html"]:
            if page.name in GENERATED:
                continue
            bar = re.findall(r'<a class="page" href="([^"]+)"[^>]*>([^<]+)</a>', page.read_text())
            self.assertEqual(bar, listed, f"the top bar of {page.name} differs from PAGES in scripts/docs/page.mjs")
        for name in GENERATED | {p.name for p in DOCS.glob("*.html")}:
            self.assertIn(name, [href for href, _ in listed], f"{name} is not in the top bar")

    def test_the_code_map_draws_this_repo_with_every_file_placed(self):
        out = pathlib.Path(tempfile.mkdtemp()) / "code-map.html"
        r = subprocess.run([sys.executable, MAP_SCRIPT, ROOT, out], capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn(" 0 not placed", r.stdout, r.stderr)
        self.assertNotIn("/*DATA*/null", out.read_text())

    def test_a_new_source_file_is_drawn_as_not_placed_instead_of_failing(self):
        tree = pathlib.Path(tempfile.mkdtemp())
        (tree / "src/client").mkdir(parents=True)
        (tree / "src/client/brandNew.ts").write_text("export const x = 1;\n")
        out = tree / "out.html"
        r = subprocess.run([sys.executable, MAP_SCRIPT, tree, out], capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("src/client/brandNew.ts", out.read_text())
        self.assertIn("not placed on the code map yet", r.stderr)


if __name__ == "__main__":
    unittest.main()
