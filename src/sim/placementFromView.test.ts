import { describe, expect, it } from "vitest";
import {
  BUILDING_STATS,
  type BuildingKind,
  canPlaceBuilding,
  type EntityId,
  getPlayerView,
  issueCommand,
  type Match,
} from "./index";
import { addTestBuilding, addTestUnit, removeTestBuilding, run, setTestCredits, snapshot, stage } from "./testing/setup";

// Whether a Building may be placed is decided from the placing Player's view.
// stage() is an open 50 by 40 Map: Player 0's HQ covers (0..2, 0..2). Every
// test here adds a Barracks of Player 0 at (0..1, 6..7), which sees down to
// row 11, and a scout that looks at row 12 once and walks home. So a Building
// placed at (0, 11) stands half on Cells in sight and half on Fogged ones.

const SITE = { x: 0, y: 11 };
/** A Cell under the far half of a Building at SITE, Fogged once the scout is home. */
const HIDDEN = { x: 1, y: 12 };
const cell = (c: { x: number; y: number }) => c.y * 50 + c.x;

/**
 * Player 0 with `kind` finished and waiting, and row 12 seen once and Fogged
 * since. `whileSeen` runs while the scout still looks at row 12.
 */
function readyBesideFog(kind: BuildingKind, whileSeen: (match: Match) => void = () => {}): Match {
  const match = stage();
  setTestCredits(match, 0, 5000);
  addTestBuilding(match, 0, "barracks", { x: 0, y: 6 });
  // The Power Plant some kinds need before the HQ starts them, out of the way.
  addTestBuilding(match, 0, "powerPlant", { x: 8, y: 0 });
  const scout = addTestUnit(match, 0, "rifleman", { x: 4, y: 12 });
  whileSeen(match);
  run(match, 1);
  expect(getPlayerView(match, 0).map.visibility[cell(HIDDEN)]).toBe("visible");
  expect(issueCommand(match, 0, { type: "startBuilding", kind })).toEqual({ ok: true });
  issueCommand(match, 0, { type: "move", unitIds: [scout], target: { x: 4, y: 3 } });
  run(match, BUILDING_STATS[kind].buildTicks);
  const view = getPlayerView(match, 0);
  expect(view.production).toMatchObject({ kind, ready: true });
  expect(view.map.visibility[cell(HIDDEN)]).toBe("fogged");
  expect(view.map.visibility[cell(SITE)]).toBe("visible");
  return match;
}

/** The other Player's Wall at HIDDEN, as that Player sees it. */
function wallAtHidden(match: Match): EntityId {
  return getPlayerView(match, 1).buildings.find((b) => b.kind === "wall" && b.x === HIDDEN.x && b.y === HIDDEN.y)!.id;
}

const place = (match: Match) => issueCommand(match, 0, { type: "placeBuilding", at: SITE });
const knowsOfEnemyAt = (match: Match, c: { x: number; y: number }) =>
  getPlayerView(match, 0).buildings.some((b) => b.owner === 1 && b.x === c.x && b.y === c.y);

describe("placing a Building is decided from the Player's view", () => {
  it("accepts a placement over a Building the Player never saw, which is then blocked: Credits back, and the Player is told", () => {
    const match = readyBesideFog("barracks");
    // Never seen: the Cell was seen empty, and the Wall went up after the scout had gone.
    addTestBuilding(match, 1, "wall", HIDDEN);
    run(match, 1);
    expect(knowsOfEnemyAt(match, HIDDEN)).toBe(false);
    expect(canPlaceBuilding(getPlayerView(match, 0), "barracks", SITE)).toBe(true);
    const before = getPlayerView(match, 0);

    expect(place(match)).toEqual({ ok: true });

    const after = getPlayerView(match, 0);
    // Not placed, and not waiting either: the finished Building is used up and its whole cost is back.
    expect(after.buildings.filter((b) => b.owner === 0 && b.kind === "barracks")).toHaveLength(1);
    expect(after.production).toBeNull();
    expect(after.credits).toBe(before.credits + BUILDING_STATS.barracks.cost);
    expect(after.blockedPlacements).toEqual([
      { kind: "barracks", owner: 0, x: SITE.x, y: SITE.y, width: 2, height: 2, tick: before.tick },
    ]);
    // All it has learned is that the placement was blocked: what is in the way, and on which of the footprint's four
    // Cells, it still does not know. (A Wall is one Cell, so a blocked Wall does tell the Cell.)
    expect(knowsOfEnemyAt(match, HIDDEN)).toBe(false);
    expect(after.map.visibility).toEqual(before.map.visibility);
    // The other Player's Wall is as it was.
    expect(getPlayerView(match, 1).buildings.some((b) => b.id === wallAtHidden(match))).toBe(true);
  });

  it("tells only the placing Player, and for one Tick", () => {
    const match = readyBesideFog("barracks");
    addTestBuilding(match, 1, "wall", HIDDEN);
    expect(getPlayerView(match, 0).blockedPlacements).toEqual([]);
    place(match);
    const told = getPlayerView(match, 0).blockedPlacements;
    expect(told).toHaveLength(1);
    expect(getPlayerView(match, 1).blockedPlacements).toEqual([]);
    run(match, 1);
    expect(getPlayerView(match, 0).blockedPlacements).toEqual(told);
    expect(getPlayerView(match, 1).blockedPlacements).toEqual([]);
    run(match, 1);
    expect(getPlayerView(match, 0).blockedPlacements).toEqual([]);
  });

  it("places the Building when the Fogged Cells are still as the Player saw them", () => {
    const match = readyBesideFog("barracks");
    expect(place(match)).toEqual({ ok: true });
    const view = getPlayerView(match, 0);
    expect(view.buildings.some((b) => b.owner === 0 && b.kind === "barracks" && b.x === SITE.x && b.y === SITE.y)).toBe(true);
    expect(view.blockedPlacements).toEqual([]);
  });

  it("rejects at once a placement over a Building the Player remembers, though it has gone since", () => {
    // Seen and then changed out of sight: the Wall stood there while the scout looked, and was lost after.
    const match = readyBesideFog("barracks", (m) => addTestBuilding(m, 1, "wall", HIDDEN));
    expect(knowsOfEnemyAt(match, HIDDEN)).toBe(true);
    removeTestBuilding(match, wallAtHidden(match));
    run(match, 1);
    expect(knowsOfEnemyAt(match, HIDDEN)).toBe(true);
    const before = snapshot(match);
    expect(place(match)).toEqual({ ok: false, reason: "something is in the way" });
    expect(snapshot(match)).toBe(before);
    expect(getPlayerView(match, 0).production).toMatchObject({ kind: "barracks", ready: true });
  });

  it("rejects at once a placement over a Building the Player remembers and that still stands", () => {
    const match = readyBesideFog("barracks", (m) => addTestBuilding(m, 1, "wall", HIDDEN));
    const before = snapshot(match);
    expect(place(match)).toEqual({ ok: false, reason: "something is in the way" });
    expect(snapshot(match)).toBe(before);
  });

  it("rejects at once a placement over a Building the Player sees", () => {
    const match = readyBesideFog("barracks");
    addTestBuilding(match, 1, "wall", { x: 1, y: 11 });
    run(match, 1);
    expect(knowsOfEnemyAt(match, { x: 1, y: 11 })).toBe(true);
    const before = snapshot(match);
    expect(place(match)).toEqual({ ok: false, reason: "something is in the way" });
    expect(snapshot(match)).toBe(before);
    expect(getPlayerView(match, 0).blockedPlacements).toEqual([]);
  });

  it("sends out no free Harvester for a Refinery that was not placed", () => {
    const match = readyBesideFog("refinery");
    addTestBuilding(match, 1, "wall", HIDDEN);
    const harvesters = (m: Match) => getPlayerView(m, 0).units.filter((u) => u.owner === 0 && u.kind === "harvester").length;
    const before = harvesters(match);
    const credits = getPlayerView(match, 0).credits;
    expect(place(match)).toEqual({ ok: true });
    run(match, 2);
    expect(harvesters(match)).toBe(before);
    expect(getPlayerView(match, 0).buildings.filter((b) => b.owner === 0 && b.kind === "refinery")).toHaveLength(1);
    expect(getPlayerView(match, 0).credits).toBeGreaterThanOrEqual(credits + BUILDING_STATS.refinery.cost);
  });

  it("gives the same Match from the same Commands", () => {
    const play = () => {
      const match = readyBesideFog("barracks");
      addTestBuilding(match, 1, "wall", HIDDEN);
      place(match);
      run(match, 20);
      return snapshot(match);
    };
    expect(play()).toBe(play());
  });
});
