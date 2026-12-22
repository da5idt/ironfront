#!/usr/bin/env python3
"""Draws the code map on the docs site: measures src/ and writes public/docs/code-map.html.

The `pages` workflow runs it before each deploy, so the published map always
matches main. The page is not committed. To see it locally:

    python3 scripts/architecture-map/build.py && npm run dev   # then open /docs/code-map.html

Usage: build.py [repo-root] [output.html]

NODES below says which files make up each box and where the box sits. A source
file that is in no box is not an error: it is drawn in a "Not placed yet" box
and named in a warning, so a new file never breaks a deploy. Give it a home
here when that happens.
"""
import json
import os
import pathlib
import re
import subprocess
import sys

HERE = pathlib.Path(__file__).resolve().parent
ROOT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else HERE.parent.parent).resolve()
OUT = pathlib.Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / "public/docs/code-map.html"
SRC = ROOT / "src"

# id, label, group, column, row, columns wide, files under src/, what it does
NODES = [
 ("main", "Main", "app", 4, 0, 1, ["client/main.ts"], "Wires the browser to the Simulation: the clock, the camera, input and drawing. Selection stays here and Commands go to the Simulation."),
 ("loop", "Tick clock", "app", 5, 0, 1, ["client/loop.ts"], "The fixed-Tick clock (ADR 0002). Real time is spent in whole Ticks and drawing interpolates by what is left over."),
 ("maps", "Maps", "data", 8, 0, 1, ["game/maps/riverford.ts"], "Hand-made Map data. Riverford has two bases, a river with three fords and five pairs of Ore Fields."),

 ("camera", "Camera, layout", "input", 0, 1, 1, ["client/camera.ts", "client/layout.ts", "client/keys.ts"], "Camera and zoom maths, where the side panel and Map view sit on screen, and the one table of what each key does."),
 ("selection", "Selection", "input", 1, 1, 1, ["client/selection.ts", "client/controlGroups.ts", "client/commandChoice.ts", "client/attackMoveMode.ts", "client/placing.ts"], "Which Units are selected, Control Groups 1 to 9, what a right-click means, Attack-move and placing a finished Building."),
 ("panels", "Side panels", "input", 0, 2, 1, ["client/sidePanel.ts", "client/buildPanel.ts", "client/buildTabs.ts", "client/trainPanel.ts", "client/buttonPainter.ts", "client/buildPanelPainter.ts", "client/trainPanelPainter.ts", "client/selectedBuildingPainter.ts", "client/powerReadout.ts", "client/powerReadoutPainter.ts", "client/sellPanel.ts", "client/sellPanelPainter.ts", "client/lockedLabel.ts"], "The HQ's build buttons on their two build tabs, the train buttons and the Sell button: where they are, what a click means, what a locked one reads, and how they are drawn. Also the power line above them."),
 ("minimap", "Minimap", "input", 1, 2, 1, ["client/minimap.ts", "client/minimapPainter.ts"], "Minimap maths and drawing. It is drawn from a Player view only, so it shows no more than the Player knows."),
 ("overlays", "Overlays", "input", 0, 3, 1, ["client/screenOverlay.ts", "client/screenOverlayPainter.ts", "client/help.ts", "client/helpPainter.ts", "client/unitMarkers.ts", "client/palette.ts"], "The Victory, defeat and Paused screens, the help screen, where selection brackets and health bars go, and the interface colours."),

 ("renderer", "Renderer", "draw", 2, 1, 1, ["client/renderer.ts"], "Draws a Player view every frame. It only reads and never changes the Match (ADR 0002)."),
 ("presentation", "Presentation", "draw", 3, 1, 1, ["client/presentation.ts"], "What the client shows that the Simulation knows nothing about: facings, animation, effects and the events sounds hang on (ADR 0003)."),
 ("buildingart", "Building art", "draw", 2, 2, 1, ["client/art/buildingArt.ts", "client/art/buildUp.ts", "client/art/buildingPainter.ts", "client/art/wallJoins.ts"], "The Buildings, painted in code, including a new Building rising from the ground."),
 ("unitart", "Unit art", "draw", 3, 2, 1, ["client/art/unitArt.ts", "client/art/unitPainter.ts"], "The Units, painted in code in every facing and frame, and drawn from the sprite sheet."),
 ("effects", "Effects", "draw", 4, 2, 1, ["client/art/effectArt.ts", "client/art/effectPainter.ts", "client/art/markerPainter.ts"], "Blasts, muzzle flashes, wrecks, a Heal and a Repair at work, plus selection brackets and health bars in pixels."),
 ("worldart", "World art", "draw", 2, 3, 1, ["client/art/pixelWorld.ts", "client/art/terrainArt.ts", "client/art/oreArt.ts", "client/art/waterArt.ts", "client/art/fogArt.ts"], "The pixel world: ground, water shimmer, Ore and Fog of War edges at 12 art pixels per Cell."),
 ("pixels", "Pixel toolkit", "draw", 3, 3, 1, ["client/art/pixelBuffer.ts", "client/art/spriteTemplate.ts", "client/art/spriteSheet.ts", "client/art/artPalette.ts", "client/art/hash.ts"], "Plain RGBA pixel buffers, the sprite templates and sheet, the one table of art colours and a seeded hash for texture."),

 ("sound", "Sound effects", "sound", 5, 1, 1, ["client/sfx/sfx.ts", "client/sfx/engine.ts", "client/sfx/mixer.ts", "client/sfx/recipes.ts", "client/sfx/hearing.ts", "client/sfx/eventCues.ts"], "Every sound effect as a recipe made in code, the mixer, how loud a sound is from where you look, and the Web Audio side."),
 ("alerts", "Alerts", "sound", 6, 1, 1, ["client/sfx/alerts.ts", "client/sfx/alertQueue.ts", "client/sfx/alertVoice.ts", "client/sfx/alertChime.ts", "client/sfx/alertBannerPainter.ts"], "Spoken alerts: which get said and when, with a chime and a banner when the browser cannot speak."),
 ("music", "Music", "sound", 5, 2, 1, ["client/sfx/musicComposer.ts", "client/sfx/musicPlayer.ts", "client/sfx/musicTimeline.ts"], "Background music composed in code from a seed and a mood, and played through Web Audio."),
 ("strip", "Sound strip", "sound", 6, 2, 1, ["client/sfx/soundStrip.ts", "client/sfx/soundStripPainter.ts"], "The sound settings strip at the bottom of the side panel."),

 ("opponent", "Opponent", "ai", 7, 1, 1, ["opponent/opponent.ts"], "The Computer Opponent. It reads only its own Player view, so Fog of War applies, and answers with Commands."),
 ("economy", "Economy", "ai", 7, 2, 1, ["opponent/economy.ts", "opponent/harvesting.ts", "opponent/buildSite.ts", "opponent/base.ts"], "What the Computer Opponent builds next and where, what it trains, and which Ore Fields its Harvesters dig."),
 ("army", "Army", "ai", 8, 2, 1, ["opponent/tactics.ts", "opponent/carrier.ts", "opponent/support.ts", "opponent/walls.ts"], "Attack wave sizes, Troop Carriers at home, where Medics and Mechanics wait, and which Wall a wave breaks when it has seen no way round."),

 ("seam", "Simulation seam", "seam", 2, 4, 5, ["sim/index.ts"], "The Simulation's only public door (ADR 0002). Everything outside src/sim imports from here."),

 ("match", "Match", "core", 1, 5, 1, ["sim/match.ts", "sim/systems.ts", "sim/handlers.ts", "sim/events.ts"], "A Match in progress: create one, issue a Command, advance a Tick. Holds the order the rules run in, one handler per Command, and what happened in a Tick that the views show once."),
 ("commands", "Commands", "core", 2, 5, 1, ["sim/commands.ts"], "Every Command a Player can give, as plain data. The person playing and the Computer Opponent use exactly this set."),
 ("view", "Player view", "core", 3, 5, 1, ["sim/view.ts"], "A Player's view of the Match: everything drawing and the Computer Opponent are allowed to know."),
 ("fog", "Fog of War", "core", 4, 5, 1, ["sim/fog.ts"], "What each Player can see, recomputed every Tick from the sight of its Units and Buildings."),
 ("mapdef", "Map definition", "core", 5, 5, 1, ["sim/mapdef.ts"], "The format of a Map as hand-written game data."),
 ("rng", "Seeded random", "core", 6, 5, 1, ["sim/rng.ts"], "Seeded random numbers. The Simulation never calls Math.random (ADR 0002)."),

 ("building", "Building", "rules", 1, 6, 1, ["sim/building.ts", "sim/sell.ts"], "Base building: the HQ builds one Building at a time and Credits are paid up front. Sell gives a Building up for half its cost."),
 ("training", "Training", "rules", 2, 6, 1, ["sim/training.ts"], "A Barracks, Vehicle Factory or Hospital works through its own short queue of Units."),
 ("combat", "Combat", "rules", 3, 6, 1, ["sim/combat.ts"], "Units shooting at Units and Buildings, and removing the dead."),
 ("harvest", "Harvest", "rules", 4, 6, 1, ["sim/harvest.ts"], "The economy loop: a Harvester digs Ore, carries it to a Refinery and turns it into Credits."),
 ("passengers", "Passengers", "rules", 5, 6, 1, ["sim/passengers.ts"], "Infantry inside Troop Carriers: Board, Unload, getting out under fire and Collecting."),
 ("tend", "Tend", "rules", 6, 6, 1, ["sim/tend.ts"], "Support Units restoring health: Medics Heal Infantry and Mechanics Repair Vehicles and Buildings."),
 ("victory", "Victory", "rules", 7, 6, 1, ["sim/victory.ts"], "A Player with no Buildings left loses at the end of that Tick."),
 ("placement", "Placement", "rules", 1, 7, 1, ["sim/placement.ts"], "Where a Player may place a Building, decided from that Player's view. One rule shared by the place Command, the preview and the Computer Opponent."),
 ("power", "Power", "rules", 2, 7, 1, ["sim/power.ts"], "What a Player's Buildings supply and draw, summed from the Buildings standing each time it is asked for."),
 ("movement", "Movement", "rules", 3, 7, 1, ["sim/movement.ts"], "Getting Units from one Cell to another. Harvest, attack and Attack-move reuse it to walk somewhere."),
 ("pathfinding", "Pathfinding", "rules", 4, 7, 1, ["sim/pathfinding.ts"], "Pure grid search: A* for routes and a nearest-Cells search for spreading a group out."),
 ("prerequisites", "Prerequisites", "rules", 5, 7, 1, ["sim/prerequisites.ts"], "The one table of which Buildings a Player must own to start a Building or train a Unit, and what is locked for a Player now."),
]
# Drawn as bars under the map. Nearly everything in the Simulation imports them, so their arrows are left off.
BARS = [
 ("state", "State", ["sim/state.ts"], "Internal state of a Match. Only code inside src/sim may touch it."),
 ("tuning", "Tuning", ["sim/tuning.ts"], "Every balance number lives here, so a tweak is a one-line change."),
 ("types", "Types", ["sim/types.ts"], "Shared vocabulary for the Simulation. Names follow GLOSSARY.md."),
]
GROUPS = [
 ("app", "App shell"), ("data", "Game data"), ("input", "Input and HUD"), ("draw", "Drawing"),
 ("sound", "Sound"), ("ai", "Computer Opponent"), ("seam", "Seam"), ("core", "Simulation core"),
 ("rules", "Rules"), ("found", "Foundations"),
]
# Plain words for each per-Tick rule in src/sim/systems.ts. A rule with no entry is shown by its function name.
SYSTEM_LABELS = {
 "forgetShownEvents": "Forget one-Tick events already shown",
 "noteMovesAtTickStart": "Note the moves under way",
 "buildProgress": "Build progress at the HQ",
 "trainUnits": "Train Units",
 "deliverFreeHarvesters": "Deliver free Harvesters",
 "moveUnits": "Move Units",
 "boardTroopCarriers": "Board Troop Carriers",
 "harvestOre": "Harvest Ore",
 "fight": "Fight",
 "getOutUnderFire": "Passengers get out under fire",
 "collectPassengers": "Collect idle Infantry",
 "tendTargets": "Heal and Repair",
 "removeDead": "Remove the dead",
 "dropOrphanedProduction": "Drop orphaned production",
 "decideVictory": "Decide Victory",
 "updateFog": "Update Fog of War",
}
STMT = re.compile(r'^\s*(import|export)\s+(type\s+)?([^;]*?)\s+from\s+["\']([^"\']+)["\']', re.M | re.S)


def warn(text):
    print(("::warning::" if os.environ.get("GITHUB_ACTIONS") else "warning: ") + text, file=sys.stderr)


def count(rel):
    with open(SRC / rel, encoding="utf-8") as f:
        return sum(1 for _ in f)


def source_files():
    """Game code and test totals. Tests and test helpers are counted, not drawn."""
    code, test_files, test_lines = [], 0, 0
    for path in sorted(SRC.rglob("*.ts")):
        rel = path.relative_to(SRC).as_posix()
        if "/testing/" in rel:
            continue
        if rel.endswith(".test.ts"):
            test_files += 1
            test_lines += count(rel)
        else:
            code.append(rel)
    return code, test_files, test_lines


def names_in(clause):
    names = [x.strip().split(" as ")[0].replace("type ", "").strip() for x in clause.strip("{} \n*").split(",")]
    return [x for x in names if x]


def resolve(rel, spec):
    target = os.path.normpath(os.path.join(os.path.dirname(rel), spec))
    return target + ("/index.ts" if (SRC / target).is_dir() else ".ts")


def tick_order(owner, label_of):
    """The rules advanceTick runs, in order, read from the SYSTEMS list, each with the box its function lives in."""
    rel = "sim/systems.ts"
    if not (SRC / rel).exists():
        return []
    text = (SRC / rel).read_text(encoding="utf-8")
    home = {}
    for _, _, clause, spec in STMT.findall(text):
        for name in names_in(clause):
            home[name] = resolve(rel, spec)
    listed = re.search(r"SYSTEMS[^=]*=\s*\[(.*?)\]", text, re.S)
    steps = []
    for fn in re.findall(r"\b([A-Za-z_]\w*)\b", listed.group(1) if listed else ""):
        box = owner.get(home.get(fn, ""), "")
        steps.append({"what": SYSTEM_LABELS.get(fn, fn), "where": label_of.get(box, ""), "fn": fn})
    return steps


def build():
    code, test_files, test_lines = source_files()
    nodes = [list(n) for n in NODES]
    placed = {f for n in nodes for f in n[6]} | {f for b in BARS for f in b[2]}
    unplaced = sorted(set(code) - placed)
    if unplaced:
        warn("not placed on the code map yet (add to NODES in scripts/architecture-map/build.py): " + ", ".join(unplaced))
        nodes.append(["unplaced", "Not placed yet", "app", 0, 0, 1, unplaced, "New files that have no box on the map yet."])
    for n in nodes:
        gone = [f for f in n[6] if f not in code]
        if gone:
            warn("listed for the code map but no longer in src/: " + ", ".join(gone))
        n[6] = [f for f in n[6] if f in code]
    nodes = [n for n in nodes if n[6]]
    bars = [b for b in BARS if all(f in code for f in b[2])]

    owner = {f: n[0] for n in nodes for f in n[6]}
    owner.update({f: b[0] for b in bars for f in b[2]})
    bar_ids = {b[0] for b in bars}
    edges, bar_in, bar_out = {}, {b: {} for b in bar_ids}, {b: set() for b in bar_ids}
    for rel in code:
        if rel not in owner:
            continue
        for _, typed, clause, spec in STMT.findall((SRC / rel).read_text(encoding="utf-8")):
            if not spec.startswith("."):
                continue
            target = resolve(rel, spec)
            if target not in owner:
                continue
            a, b = owner[rel], owner[target]
            if a == b:
                continue
            if b in bar_ids:
                bar_in[b].setdefault(a, set()).add(rel)
            elif a in bar_ids:
                bar_out[a].add(b)
            else:
                e = edges.setdefault((a, b), {"from": a, "to": b, "typeOnly": True, "pairs": set(), "names": []})
                if not typed:
                    e["typeOnly"] = False
                e["pairs"].add((os.path.basename(rel), os.path.basename(target)))
                e["names"] += [x for x in names_in(clause) if x not in e["names"]]

    def files_of(paths):
        return [{"path": "src/" + p, "lines": count(p)} for p in paths]

    out_nodes = []
    for nid, label, group, col, row, span, files, desc in nodes:
        fl = files_of(files)
        out_nodes.append({"id": nid, "label": label, "group": group, "col": col, "row": row, "span": span,
                          "files": fl, "lines": sum(f["lines"] for f in fl), "desc": desc})
    out_bars = []
    for bid, label, files, desc in bars:
        fl = files_of(files)
        out_bars.append({"id": bid, "label": label, "group": "found", "files": fl, "lines": sum(f["lines"] for f in fl),
                         "desc": desc, "importers": sorted(bar_in[bid]),
                         "importerFiles": len(set().union(*bar_in[bid].values())) if bar_in[bid] else 0,
                         "imports": sorted(bar_out[bid])})
    git = subprocess.run(["git", "-C", str(ROOT), "log", "-1", "--format=%h|%cs"], capture_output=True, text=True)
    commit, _, date = git.stdout.strip().partition("|")
    label_of = {n["id"]: n["label"] for n in out_nodes + out_bars}
    return {
        "nodes": out_nodes, "bars": out_bars, "groups": [{"id": g, "label": l} for g, l in GROUPS],
        "edges": [{**e, "pairs": sorted(e["pairs"])} for e in sorted(edges.values(), key=lambda e: (e["from"], e["to"]))],
        "tick": tick_order(owner, label_of),
        "meta": {"commit": commit, "date": date, "files": len(code),
                 "lines": sum(n["lines"] for n in out_nodes) + sum(b["lines"] for b in out_bars),
                 "testFiles": test_files, "testLines": test_lines,
                 "simFiles": sum(1 for f in code if f.startswith("sim/")), "unplaced": len(unplaced)},
    }


if __name__ == "__main__":
    data = build()
    page = (HERE / "template.html").read_text(encoding="utf-8")
    if "/*DATA*/null" not in page:
        sys.exit("template.html has lost its /*DATA*/null marker")
    # "</" is escaped so no file or export name can close the script element early.
    page = page.replace("/*DATA*/null", json.dumps(data, separators=(",", ":")).replace("</", "<\\/"))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(page, encoding="utf-8")
    m = data["meta"]
    print(f"code map: {len(data['nodes'])} boxes, {len(data['edges'])} arrows, {m['files']} files, {m['lines']} lines, {m['unplaced']} not placed -> {OUT}")
