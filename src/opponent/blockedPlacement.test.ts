import { describe, expect, it } from "vitest";
import {
  advanceTick,
  BUILDING_STATS,
  type CellPos,
  cellIndexIn,
  type Command,
  getPlayerView,
  type Match,
} from "../sim";
import { testMap } from "../sim/testing/maps";
import { addTestBuilding, addTestUnit, removeTestBuilding, setTestCredits } from "../sim/testing/setup";
import { footprintsOverlap } from "./buildSite";
import { createOpponent } from "./opponent";
import { base, type Given, play, PLENTY } from "./testing/stage";

// The Computer Opponent places from its view like any Player, so a spot it
// believes free can hold a Building it has not seen. Staged on a Map of 40 by
// 40 Cells: Ore in rows 14 to 16 draws its second Refinery south of a Barracks
// at (0..1, 6..7), whose sight ends at row 11. Row 12 was seen once (a Turret
// stood at (3, 12) for a Tick and is gone) and is Fogged, so the Refinery's
// site (0, 11) lies half in sight and half in Fog of War.

const SITE: CellPos = { x: 0, y: 11 };
/** A Fogged Cell under the Refinery's site. */
const HIDDEN: CellPos = { x: 1, y: 12 };
const REFINERY = BUILDING_STATS.refinery;

function stagedBesideFog(): Match {
  const rows = Array.from({ length: 40 }, (_, y) => (y >= 14 && y <= 16 ? "******" + ".".repeat(34) : ".".repeat(40)));
  const match = base(["barracks"], [{ x: 0, y: 6 }], testMap(rows));
  setTestCredits(match, 0, PLENTY);
  addTestBuilding(match, 0, "turret", { x: 3, y: 12 });
  advanceTick(match);
  removeTestBuilding(match, getPlayerView(match, 0).buildings.find((b) => b.kind === "turret")!.id);
  advanceTick(match);
  const view = getPlayerView(match, 0);
  expect(view.map.visibility[cellIndexIn(view.map, HIDDEN.x, HIDDEN.y)]).toBe("fogged");
  return match;
}

const placements = (given: readonly Given[]): CellPos[] =>
  given.flatMap((g) => (g.command.type === "placeBuilding" ? [g.command.at] : []));
const refineries = (match: Match) => getPlayerView(match, 0).buildings.filter((b) => b.owner === 0 && b.kind === "refinery");
const refineryAt = (at: CellPos) => ({ ...at, width: REFINERY.width, height: REFINERY.height });
const overlapsSite = (at: CellPos) => footprintsOverlap(refineryAt(at), refineryAt(SITE));
/** Ticks for the HQ to build a Refinery three times over, with the thinks between. */
const THREE_REFINERIES = 3 * REFINERY.buildTicks + 100;
const isStartOfRefinery = (c: Command) => c.type === "startBuilding" && c.kind === "refinery";

describe("Computer Opponent and a placement blocked by a Building it has not seen", () => {
  it("places its Refinery on the half-Fogged site when nothing is hidden there", () => {
    const match = stagedBesideFog();
    const given = play(match, createOpponent(0, 1), REFINERY.buildTicks + 20);
    expect(placements(given)).toEqual([SITE]);
    expect(refineries(match).map((b) => ({ x: b.x, y: b.y }))).toContainEqual(SITE);
  });

  it("builds the Refinery again and puts it clear of the spot where it was blocked", () => {
    const match = stagedBesideFog();
    // Never seen: the Cell was seen empty, and the Wall went up out of sight.
    addTestBuilding(match, 1, "wall", HIDDEN);
    const opponent = createOpponent(0, 1);
    const first = play(match, opponent, REFINERY.buildTicks + 20, { done: (given) => placements(given).length > 0 });
    expect(placements(first)).toEqual([SITE]);
    expect(refineries(match)).toHaveLength(1);
    expect(getPlayerView(match, 0).production).toBeNull();

    let knewOfTheWall = true;
    const later = play(match, opponent, THREE_REFINERIES, {
      before: (c) => {
        if (c.type === "placeBuilding") knewOfTheWall = getPlayerView(match, 0).buildings.some((b) => b.kind === "wall");
      },
      done: () => refineries(match).length === 2,
    });
    expect(later.filter((g) => isStartOfRefinery(g.command))).toHaveLength(1);
    expect(placements(later)).toHaveLength(1);
    expect(overlapsSite(placements(later)[0]!)).toBe(false);
    expect(refineries(match)).toHaveLength(2);
    // It chose the new spot without having seen the Wall: only its own blocked placement kept it off the old one.
    expect(knewOfTheWall).toBe(false);
  });

  it("keeps off the spot for good while it stays out of sight, though what blocked it has gone", () => {
    const match = stagedBesideFog();
    addTestBuilding(match, 1, "wall", HIDDEN);
    const opponent = createOpponent(0, 1);
    play(match, opponent, REFINERY.buildTicks + 20, { done: (given) => placements(given).length > 0 });
    // Changed out of sight: the Wall is gone, which the Opponent cannot know.
    removeTestBuilding(match, getPlayerView(match, 1).buildings.find((b) => b.kind === "wall")!.id);
    const later = play(match, opponent, THREE_REFINERIES, { done: () => refineries(match).length === 2 });
    expect(placements(later)).toHaveLength(1);
    expect(overlapsSite(placements(later)[0]!)).toBe(false);
  });

  it("trusts its view of the spot again once it sees all of it", () => {
    const match = stagedBesideFog();
    addTestBuilding(match, 1, "wall", HIDDEN);
    const opponent = createOpponent(0, 1);
    play(match, opponent, REFINERY.buildTicks + 20, { done: (given) => placements(given).length > 0 });
    removeTestBuilding(match, getPlayerView(match, 1).buildings.find((b) => b.kind === "wall")!.id);
    // A Rifleman of its own comes by and sees the whole spot, empty.
    addTestUnit(match, 0, "rifleman", { x: 3, y: 13 });
    const later = play(match, opponent, THREE_REFINERIES, { done: () => refineries(match).length === 2 });
    expect(placements(later)).toEqual([SITE]);
    expect(refineries(match).map((b) => ({ x: b.x, y: b.y }))).toContainEqual(SITE);
  });
});
