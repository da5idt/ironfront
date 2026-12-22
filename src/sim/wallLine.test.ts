import { describe, expect, it } from "vitest";
import {
  BUILDING_STATS,
  type CellPos,
  type Command,
  getPlayerView,
  issueCommand,
  type Match,
  planBuildingLine,
  TICKS_PER_SECOND,
} from "./index";
import { addTestBuilding, addTestUnit, removeTestBuilding, run, runUntil, setTestCredits, snapshot, stage } from "./testing/setup";
import { laidInLines } from "./tuning";

// stage() is an open 50 by 40 Map with the starting bases in its corners:
// Player 0's HQ covers (0..2, 0..2) and its Refinery (4..6, 0..1), so row 4
// from x = 4 on is free ground within a Wall's reach of them.

const WALL = BUILDING_STATS.wall.cost;

/** A Match in which Player 0's HQ has a Wall finished and waiting, with that many Credits left. */
function wallReady(credits = 1000): Match {
  const match = stage();
  issueCommand(match, 0, { type: "startBuilding", kind: "wall" });
  run(match, BUILDING_STATS.wall.buildTicks);
  setTestCredits(match, 0, credits);
  return match;
}

/** The Cells of Player 0's Walls as it sees them, in reading order. */
function walls(match: Match): CellPos[] {
  return getPlayerView(match, 0)
    .buildings.filter((b) => b.owner === 0 && b.kind === "wall")
    .map((b) => ({ x: b.x, y: b.y }))
    .sort((a, b) => a.y - b.y || a.x - b.x);
}

const credits = (match: Match) => getPlayerView(match, 0).credits;
const line = (from: CellPos, to: CellPos): Command => ({ type: "placeBuilding", at: from, to });
const row = (y: number, ...xs: number[]) => xs.map((x) => ({ x, y }));

describe("laying a line of Walls with one Command", () => {
  it("places five Walls over five free Cells and charges four more Walls' cost", () => {
    const match = wallReady(1000);
    expect(issueCommand(match, 0, line({ x: 4, y: 4 }, { x: 8, y: 4 }))).toEqual({ ok: true });
    expect(walls(match)).toEqual(row(4, 4, 5, 6, 7, 8));
    expect(WALL).toBe(50);
    expect(credits(match)).toBe(1000 - 200);
    expect(getPlayerView(match, 0).production).toBeNull();
  });

  it("runs from the start Cell towards the end Cell, whichever way that is", () => {
    const match = wallReady(1000);
    expect(issueCommand(match, 0, line({ x: 8, y: 4 }, { x: 6, y: 4 })).ok).toBe(true);
    expect(walls(match)).toEqual(row(4, 6, 7, 8));
    expect(credits(match)).toBe(900);
  });

  it("stops before a Cell that cannot take a Wall, and charges only for what it placed", () => {
    const match = wallReady(1000);
    addTestUnit(match, 0, "rifleman", { x: 7, y: 4 });
    expect(issueCommand(match, 0, line({ x: 4, y: 4 }, { x: 9, y: 4 }))).toEqual({ ok: true });
    // Nothing beyond the Rifleman either: a line is one run of Walls, not every free Cell on the way.
    expect(walls(match)).toEqual(row(4, 4, 5, 6));
    expect(credits(match)).toBe(1000 - 100);
  });

  it("stops when the Credits run out, and charges only for what it placed", () => {
    const match = wallReady(120);
    expect(issueCommand(match, 0, line({ x: 4, y: 4 }, { x: 8, y: 4 }))).toEqual({ ok: true });
    expect(walls(match)).toEqual(row(4, 4, 5, 6));
    expect(credits(match)).toBe(20);
  });

  it("places the one Wall already paid for when there are no Credits at all", () => {
    const match = wallReady(0);
    expect(issueCommand(match, 0, line({ x: 4, y: 4 }, { x: 8, y: 4 }))).toEqual({ ok: true });
    expect(walls(match)).toEqual(row(4, 4));
    expect(credits(match)).toBe(0);
  });

  it("snaps a diagonal to the longer of its row or column", () => {
    const along = wallReady(1000);
    issueCommand(along, 0, line({ x: 4, y: 4 }, { x: 8, y: 6 }));
    expect(walls(along)).toEqual(row(4, 4, 5, 6, 7, 8));

    const down = wallReady(1000);
    issueCommand(down, 0, line({ x: 4, y: 4 }, { x: 5, y: 7 }));
    expect(walls(down)).toEqual([4, 5, 6, 7].map((y) => ({ x: 4, y })));

    // As far along as down: the row, so the same drag always gives the same line.
    const even = wallReady(1000);
    issueCommand(even, 0, line({ x: 4, y: 4 }, { x: 6, y: 6 }));
    expect(walls(even)).toEqual(row(4, 4, 5, 6));
  });

  it("is rejected, with nothing placed or charged, when its first Cell cannot take a Wall", () => {
    const match = wallReady(1000);
    const before = snapshot(match);
    // The first Cell is on the Refinery; every other Cell of the line is free.
    expect(issueCommand(match, 0, line({ x: 4, y: 1 }, { x: 4, y: 6 }))).toEqual({ ok: false, reason: "something is in the way" });
    expect(snapshot(match)).toBe(before);
    expect(getPlayerView(match, 0).production).toMatchObject({ kind: "wall", ready: true });
  });

  it("places one Wall and charges nothing more when the start and end are one Cell, or no end is named", () => {
    const same = wallReady(1000);
    issueCommand(same, 0, line({ x: 4, y: 4 }, { x: 4, y: 4 }));
    expect(walls(same)).toEqual(row(4, 4));
    expect(credits(same)).toBe(1000);

    const none = wallReady(1000);
    issueCommand(none, 0, { type: "placeBuilding", at: { x: 4, y: 4 } });
    expect(walls(none)).toEqual(row(4, 4));
    expect(credits(none)).toBe(1000);
  });

  it("is only for kinds laid in lines, by the tuning numbers: a Barracks with an end Cell is placed once", () => {
    expect(laidInLines("wall")).toBe(true);
    expect(laidInLines("barracks")).toBe(false);
    const match = stage();
    issueCommand(match, 0, { type: "startBuilding", kind: "barracks" });
    run(match, BUILDING_STATS.barracks.buildTicks);
    const before = credits(match);
    expect(issueCommand(match, 0, line({ x: 0, y: 6 }, { x: 9, y: 6 }))).toEqual({ ok: true });
    expect(getPlayerView(match, 0).buildings.filter((b) => b.kind === "barracks")).toHaveLength(1);
    expect(credits(match)).toBe(before);
  });

  it("gives the same Match from the same Commands", () => {
    const play = () => {
      const match = wallReady(170);
      addTestUnit(match, 1, "rifleman", { x: 6, y: 4 });
      issueCommand(match, 0, line({ x: 4, y: 4 }, { x: 9, y: 4 }));
      run(match, TICKS_PER_SECOND);
      return snapshot(match);
    };
    expect(play()).toBe(play());
  });
});

describe("a line of Walls and Fog of War", () => {
  /**
   * Player 0 has a Wall ready and has seen row 12 once: a Rifleman stood at
   * (4, 12) and walked home, so those Cells are Fogged. An enemy Wall then
   * went up at (6, 12), which Player 0 has not seen.
   */
  function unseenWallOnTheLine(): Match {
    const match = wallReady(1000);
    addTestBuilding(match, 0, "barracks", { x: 0, y: 6 });
    const scout = addTestUnit(match, 0, "rifleman", { x: 4, y: 12 });
    issueCommand(match, 0, { type: "move", unitIds: [scout], target: { x: 4, y: 3 } });
    runUntil(match, () => getPlayerView(match, 0).map.visibility[12 * 50 + 6] === "fogged");
    addTestBuilding(match, 1, "wall", { x: 6, y: 12 });
    run(match, 1);
    return match;
  }

  it("plans from the Player's view alone: a Building it has not seen is not shown as in the way", () => {
    const match = unseenWallOnTheLine();
    const view = getPlayerView(match, 0);
    expect(view.buildings.some((b) => b.owner === 1 && b.x === 6 && b.y === 12)).toBe(false);
    const plan = planBuildingLine(view, "wall", { x: 4, y: 12 }, { x: 8, y: 12 });
    expect(plan.cells.map((c) => c.state)).toEqual(["placed", "placed", "placed", "placed", "placed"]);
  });

  it("lays the line at its full length over a Building the Player has not seen: only that Wall is blocked and only its cost comes back", () => {
    const match = unseenWallOnTheLine();
    const tick = getPlayerView(match, 0).tick;
    expect(issueCommand(match, 0, line({ x: 4, y: 12 }, { x: 8, y: 12 }))).toEqual({ ok: true });
    // A gap where the unseen Wall stands, and the line goes on beyond it.
    expect(walls(match)).toEqual(row(12, 4, 5, 7, 8));
    // Four more Walls charged as planned, and the blocked one's price back.
    expect(credits(match)).toBe(1000 - 4 * WALL + WALL);
    expect(getPlayerView(match, 0).production).toBeNull();
    expect(getPlayerView(match, 0).blockedPlacements).toEqual([
      { kind: "wall", owner: 0, x: 6, y: 12, width: 1, height: 1, tick },
    ]);
    expect(getPlayerView(match, 1).blockedPlacements).toEqual([]);
  });

  it("accepts a line whose first Cell holds a Building the Player has not seen: the Wall the HQ built is blocked and its cost comes back", () => {
    const match = unseenWallOnTheLine();
    expect(issueCommand(match, 0, line({ x: 6, y: 12 }, { x: 8, y: 12 }))).toEqual({ ok: true });
    expect(walls(match)).toEqual(row(12, 7, 8));
    expect(credits(match)).toBe(1000 - 2 * WALL + WALL);
    expect(getPlayerView(match, 0).production).toBeNull();
    expect(getPlayerView(match, 0).blockedPlacements).toMatchObject([{ kind: "wall", x: 6, y: 12 }]);
  });

  it("accepts one Wall on a Building the Player has not seen: nothing is placed and its cost comes back", () => {
    const match = unseenWallOnTheLine();
    expect(issueCommand(match, 0, { type: "placeBuilding", at: { x: 6, y: 12 } })).toEqual({ ok: true });
    expect(walls(match)).toEqual([]);
    expect(credits(match)).toBe(1000 + WALL);
    expect(getPlayerView(match, 0).production).toBeNull();
    expect(getPlayerView(match, 0).blockedPlacements).toMatchObject([{ kind: "wall", x: 6, y: 12 }]);
  });

  it("plans from what the Player remembers: a line stops at a Wall it saw there, though that Wall has gone since", () => {
    const match = wallReady(1000);
    addTestBuilding(match, 0, "barracks", { x: 0, y: 6 });
    const scout = addTestUnit(match, 0, "rifleman", { x: 4, y: 12 });
    addTestBuilding(match, 1, "wall", { x: 6, y: 12 });
    run(match, 1);
    issueCommand(match, 0, { type: "move", unitIds: [scout], target: { x: 4, y: 3 } });
    runUntil(match, () => getPlayerView(match, 0).map.visibility[12 * 50 + 6] === "fogged");
    const seen = getPlayerView(match, 0).buildings.find((b) => b.owner === 1 && b.x === 6 && b.y === 12)!;
    expect(seen.remembered).toBe(true);
    removeTestBuilding(match, seen.id);
    run(match, 1);
    expect(issueCommand(match, 0, line({ x: 4, y: 12 }, { x: 8, y: 12 }))).toEqual({ ok: true });
    expect(walls(match)).toEqual(row(12, 4, 5));
    expect(credits(match)).toBe(1000 - WALL);
    expect(getPlayerView(match, 0).blockedPlacements).toEqual([]);
  });

  it("moves an enemy Unit the Player cannot see off the line, and builds through", () => {
    const match = unseenWallOnTheLine();
    // East of the unseen Wall, on ground that is Fogged too.
    const hidden = addTestUnit(match, 1, "medic", { x: 8, y: 12 });
    expect(getPlayerView(match, 0).units.some((u) => u.id === hidden)).toBe(false);
    expect(issueCommand(match, 0, line({ x: 7, y: 12 }, { x: 8, y: 12 }))).toEqual({ ok: true });
    expect(walls(match)).toEqual(row(12, 7, 8));
    expect(credits(match)).toBe(1000 - 50);
    const moved = getPlayerView(match, 1).units.find((u) => u.id === hidden)!;
    expect(Math.floor(moved.y) === 12 && Math.floor(moved.x) >= 6 && Math.floor(moved.x) <= 8).toBe(false);
  });

  it("stops at Unexplored ground, in the plan and in the Command alike", () => {
    const match = wallReady(1000);
    const view = getPlayerView(match, 0);
    // Row 4 east of the Refinery: how far the Player has seen is found from its own view.
    const firstUnseen = [...Array(14).keys()].map((i) => i + 4).find((x) => view.map.visibility[4 * 50 + x] === "unexplored")!;
    expect(firstUnseen).toBeGreaterThan(5);
    expect(firstUnseen).toBeLessThanOrEqual(13);
    const from = { x: firstUnseen - 2, y: 4 };
    const to = { x: firstUnseen + 1, y: 4 };
    expect(planBuildingLine(view, "wall", from, to).cells.map((c) => c.state)).toEqual(["placed", "placed", "blocked", "blocked"]);
    issueCommand(match, 0, line(from, to));
    expect(walls(match)).toEqual(row(4, firstUnseen - 2, firstUnseen - 1));
  });
});

describe("the plan of a line, as the Player's view gives it", () => {
  it("marks each Cell placed, blocked or not affordable, with what it will cost beyond the Wall already paid for", () => {
    const match = wallReady(1000);
    const plan = planBuildingLine(getPlayerView(match, 0), "wall", { x: 4, y: 4 }, { x: 8, y: 4 });
    expect(plan).toEqual({
      cells: row(4, 4, 5, 6, 7, 8).map((c) => ({ ...c, state: "placed" })),
      placed: 5,
      cost: 200,
    });
  });

  it("marks the Cell that stops the line, and every Cell after it, with why it stopped", () => {
    const blocked = wallReady(1000);
    addTestUnit(blocked, 0, "rifleman", { x: 6, y: 4 });
    const a = planBuildingLine(getPlayerView(blocked, 0), "wall", { x: 4, y: 4 }, { x: 8, y: 4 });
    expect(a.cells.map((c) => c.state)).toEqual(["placed", "placed", "blocked", "blocked", "blocked"]);
    expect([a.placed, a.cost]).toEqual([2, 50]);

    const poor = wallReady(60);
    const b = planBuildingLine(getPlayerView(poor, 0), "wall", { x: 4, y: 4 }, { x: 8, y: 4 });
    expect(b.cells.map((c) => c.state)).toEqual(["placed", "placed", "unaffordable", "unaffordable", "unaffordable"]);
    expect([b.placed, b.cost]).toEqual([2, 50]);
  });

  it("is never longer than the Map, however far off the end Cell is named", () => {
    const match = wallReady(1000);
    const far = { x: 2_000_000, y: 4 };
    const plan = planBuildingLine(getPlayerView(match, 0), "wall", { x: 4, y: 4 }, far);
    expect(plan.cells.length).toBeLessThanOrEqual(50);
    expect(plan.cells.slice(0, 6).map((c) => c.state)).toEqual(["placed", "placed", "placed", "placed", "placed", "placed"]);
    expect(issueCommand(match, 0, line({ x: 4, y: 4 }, far))).toEqual({ ok: true });
    expect(walls(match).length).toBe(plan.placed);
  });

  it("places nothing when the first Cell cannot take a Wall", () => {
    const match = wallReady(1000);
    const plan = planBuildingLine(getPlayerView(match, 0), "wall", { x: 4, y: 1 }, { x: 4, y: 4 });
    expect(plan.cells.map((c) => c.state)).toEqual(["blocked", "blocked", "blocked", "blocked"]);
    expect([plan.placed, plan.cost]).toEqual([0, 0]);
  });
});
