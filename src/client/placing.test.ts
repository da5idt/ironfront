import { describe, expect, it } from "vitest";
import {
  advanceTick,
  BUILDING_STATS,
  createMatch,
  getPlayerView,
  HQ_BUILDS,
  issueCommand,
  type Match,
  type PlayerView,
} from "../sim";
import { openMap } from "../sim/testing/maps";
import { addTestBuilding, addTestUnit, setTestCredits } from "../sim/testing/setup";
import { BLOCKED_PLACEMENT_HINT, blockedPlacementNews, lineHint, placedByDragging, placingLinePreview, placingLineRelease, placingMapClick, placingPreview } from "./placing";

/** A Match whose HQ has a Barracks ready to place. */
function readyBarracks(): Match {
  const match = createMatch(openMap(30, 30), 1);
  issueCommand(match, 0, { type: "startBuilding", kind: "barracks" });
  for (let t = 0; t < BUILDING_STATS.barracks.buildTicks; t++) advanceTick(match);
  return match;
}

/**
 * The Cell under the mouse for a free spot below the base (the Barracks' top-left
 * at 0,6, as in the Simulation's own placing tests), and for the HQ's middle.
 */
function spots(view: PlayerView) {
  const hq = view.buildings.find((b) => b.owner === 0 && b.kind === "hq")!;
  return { free: { x: 1, y: 7 }, onHq: { x: hq.x + 1, y: hq.y + 1 } };
}

describe("the placing preview", () => {
  it("follows the Cell under the mouse, green where the Building fits and red where not", () => {
    const view = getPlayerView(readyBarracks(), 0);
    const { free, onHq } = spots(view);
    expect(placingPreview(view, "barracks", free)).toEqual({
      kind: "barracks",
      at: { x: free.x - 1, y: free.y - 1 },
      valid: true,
    });
    expect(placingPreview(view, "barracks", onHq).valid).toBe(false);
  });
});

describe("clicking the Map while placing", () => {
  it("places the Building with one left-click on a spot where it fits", () => {
    const match = readyBarracks();
    const view = getPlayerView(match, 0);
    const outcome = placingMapClick(view, "barracks", spots(view).free, "left");
    expect(outcome.type).toBe("place");
    if (outcome.type !== "place") return;
    expect(issueCommand(match, 0, outcome.command)).toEqual({ ok: true });
    expect(getPlayerView(match, 0).buildings.some((b) => b.kind === "barracks")).toBe(true);
  });

  it("stays in placing mode, saying it can't build there, on a spot where it doesn't fit", () => {
    const view = getPlayerView(readyBarracks(), 0);
    expect(placingMapClick(view, "barracks", spots(view).onHq, "left")).toEqual({ type: "cantBuildThere" });
  });

  it("cancels placing with a right-click, wherever it lands", () => {
    const view = getPlayerView(readyBarracks(), 0);
    expect(placingMapClick(view, "barracks", spots(view).free, "right")).toEqual({ type: "cancel" });
    expect(placingMapClick(view, "barracks", spots(view).onHq, "right")).toEqual({ type: "cancel" });
  });
});

/** A Match whose HQ has a Wall ready to place, with that many Credits left. */
function readyWall(credits: number): Match {
  const match = createMatch(openMap(30, 30), 1);
  issueCommand(match, 0, { type: "startBuilding", kind: "wall" });
  for (let t = 0; t < BUILDING_STATS.wall.buildTicks; t++) advanceTick(match);
  setTestCredits(match, 0, credits);
  return match;
}

/** Player 0's Walls as it sees them, as "x,y" in reading order. */
function wallCells(match: Match): string[] {
  return getPlayerView(match, 0)
    .buildings.filter((b) => b.owner === 0 && b.kind === "wall")
    .sort((a, b) => a.y - b.y || a.x - b.x)
    .map((b) => `${b.x},${b.y}`);
}

describe("which Buildings are placed by dragging", () => {
  it("is the Wall and no other", () => {
    expect(HQ_BUILDS.filter(placedByDragging)).toEqual(["wall"]);
  });
});

describe("the preview of a line of Walls while dragging", () => {
  it("shows each Cell from where the mouse went down to where it is, and what the line will cost", () => {
    const view = getPlayerView(readyWall(1000), 0);
    expect(placingLinePreview(view, "wall", { x: 4, y: 4 }, { x: 8, y: 4 })).toEqual({
      kind: "wall",
      at: { x: 4, y: 4 },
      valid: true,
      line: [4, 5, 6, 7, 8].map((x) => ({ x, y: 4, state: "placed" })),
      placed: 5,
      cost: 200,
    });
  });

  it("snaps a diagonal drag to the longer of its row or column", () => {
    const view = getPlayerView(readyWall(1000), 0);
    const cellsOf = (to: { x: number; y: number }) =>
      placingLinePreview(view, "wall", { x: 4, y: 4 }, to).line.map((c) => `${c.x},${c.y}`);
    expect(cellsOf({ x: 7, y: 5 })).toEqual(["4,4", "5,4", "6,4", "7,4"]);
    expect(cellsOf({ x: 5, y: 7 })).toEqual(["4,4", "4,5", "4,6", "4,7"]);
  });

  it("shows the Cells the Credits do not reach, and is not valid when the first Cell cannot take a Wall", () => {
    const poor = placingLinePreview(getPlayerView(readyWall(60), 0), "wall", { x: 4, y: 4 }, { x: 7, y: 4 });
    expect(poor.line.map((c) => c.state)).toEqual(["placed", "placed", "unaffordable", "unaffordable"]);
    expect(poor).toMatchObject({ valid: true, placed: 2, cost: 50 });

    const view = getPlayerView(readyWall(1000), 0);
    const hq = view.buildings.find((b) => b.kind === "hq")!;
    const onHq = placingLinePreview(view, "wall", { x: hq.x, y: hq.y }, { x: hq.x, y: hq.y + 6 });
    expect(onHq).toMatchObject({ valid: false, placed: 0, cost: 0 });
    expect(onHq.line.every((c) => c.state === "blocked")).toBe(true);
  });

  // Each row: Credits, where an own Rifleman stands in the way (or nowhere), the drag.
  it.each([
    { credits: 1000, blocker: null, from: { x: 4, y: 4 }, to: { x: 8, y: 4 } },
    { credits: 1000, blocker: { x: 6, y: 4 }, from: { x: 4, y: 4 }, to: { x: 9, y: 4 } },
    { credits: 120, blocker: null, from: { x: 4, y: 4 }, to: { x: 4, y: 9 } },
    { credits: 70, blocker: { x: 4, y: 7 }, from: { x: 4, y: 4 }, to: { x: 5, y: 9 } },
    { credits: 0, blocker: null, from: { x: 8, y: 5 }, to: { x: 4, y: 6 } },
    { credits: 1000, blocker: null, from: { x: 4, y: 4 }, to: { x: 4, y: 4 } },
    { credits: 1000, blocker: null, from: { x: 3, y: 5 }, to: { x: -4, y: 5 } },
  ])("shows as placed exactly the Cells the Command then places, and the Credits it then charges ($credits, $from, $to)", (c) => {
    const match = readyWall(c.credits);
    if (c.blocker) addTestUnit(match, 0, "rifleman", c.blocker);
    const view = getPlayerView(match, 0);
    const preview = placingLinePreview(view, "wall", c.from, c.to);
    const outcome = placingLineRelease(view, "wall", c.from, c.to);
    expect(outcome.type).toBe("place");
    if (outcome.type !== "place") return;
    expect(issueCommand(match, 0, outcome.command)).toEqual({ ok: true });
    expect(wallCells(match)).toEqual(
      preview.line
        .filter((cell) => cell.state === "placed")
        .sort((a, b) => a.y - b.y || a.x - b.x)
        .map((cell) => `${cell.x},${cell.y}`),
    );
    expect(wallCells(match)).toHaveLength(preview.placed);
    expect(getPlayerView(match, 0).credits).toBe(c.credits - preview.cost);
  });
});

describe("letting go of the mouse while placing a Wall", () => {
  it("places one Wall on a click with no drag, for nothing more", () => {
    const match = readyWall(1000);
    const outcome = placingLineRelease(getPlayerView(match, 0), "wall", { x: 4, y: 4 }, { x: 4, y: 4 });
    expect(outcome).toEqual({ type: "place", command: { type: "placeBuilding", at: { x: 4, y: 4 }, to: { x: 4, y: 4 } } });
    if (outcome.type !== "place") return;
    issueCommand(match, 0, outcome.command);
    expect(wallCells(match)).toEqual(["4,4"]);
    expect(getPlayerView(match, 0).credits).toBe(1000);
  });

  it("stays in placing mode, saying it can't build there, when the first Cell cannot take a Wall", () => {
    const view = getPlayerView(readyWall(1000), 0);
    const hq = view.buildings.find((b) => b.kind === "hq")!;
    expect(placingLineRelease(view, "wall", { x: hq.x, y: hq.y }, { x: hq.x + 8, y: hq.y })).toEqual({ type: "cantBuildThere" });
  });
});

describe("the words under a line of Walls", () => {
  it("say how many Walls go down and what they cost beyond the one already paid for", () => {
    const view = getPlayerView(readyWall(1000), 0);
    expect(lineHint(placingLinePreview(view, "wall", { x: 4, y: 4 }, { x: 8, y: 4 }))).toBe("5 Walls: 200 Credits more");
    expect(lineHint(placingLinePreview(view, "wall", { x: 4, y: 4 }, { x: 4, y: 4 }))).toBe("1 Wall: already paid for");
  });

  it("say why the line is shorter than the drag", () => {
    const poor = getPlayerView(readyWall(60), 0);
    expect(lineHint(placingLinePreview(poor, "wall", { x: 4, y: 4 }, { x: 8, y: 4 }))).toBe(
      "2 of 5 Walls: 50 Credits more (not enough Credits for the rest)",
    );
    const match = readyWall(1000);
    addTestUnit(match, 0, "rifleman", { x: 7, y: 4 });
    const view = getPlayerView(match, 0);
    expect(lineHint(placingLinePreview(view, "wall", { x: 4, y: 4 }, { x: 8, y: 4 }))).toBe(
      "3 of 5 Walls: 100 Credits more (the way is blocked)",
    );
    const hq = view.buildings.find((b) => b.kind === "hq")!;
    expect(lineHint(placingLinePreview(view, "wall", { x: hq.x, y: hq.y }, { x: hq.x + 4, y: hq.y }))).toBe("Can't build there");
  });
});

describe("being told that a placement was blocked", () => {
  /**
   * A Barracks placed half in Fog of War on a Wall of the other Player that
   * went up out of sight: the staging of the Simulation's own tests.
   */
  function blockedBarracks(): Match {
    const match = createMatch(openMap(50, 40), 1);
    addTestBuilding(match, 0, "barracks", { x: 0, y: 6 });
    const scout = addTestUnit(match, 0, "rifleman", { x: 4, y: 12 });
    advanceTick(match);
    issueCommand(match, 0, { type: "startBuilding", kind: "barracks" });
    issueCommand(match, 0, { type: "move", unitIds: [scout], target: { x: 4, y: 3 } });
    for (let t = 0; t < BUILDING_STATS.barracks.buildTicks; t++) advanceTick(match);
    addTestBuilding(match, 1, "wall", { x: 1, y: 12 });
    const outcome = placingMapClick(getPlayerView(match, 0), "barracks", { x: 1, y: 12 }, "left");
    expect(outcome).toEqual({ type: "place", command: { type: "placeBuilding", at: { x: 0, y: 11 } } });
    expect(issueCommand(match, 0, { type: "placeBuilding", at: { x: 0, y: 11 } })).toEqual({ ok: true });
    return match;
  }

  it("has nothing to tell in a view with no blocked placement", () => {
    const match = readyBarracks();
    expect(blockedPlacementNews(getPlayerView(match, 0), null)).toBeNull();
    issueCommand(match, 0, { type: "placeBuilding", at: { x: 0, y: 6 } });
    expect(blockedPlacementNews(getPlayerView(match, 0), null)).toBeNull();
  });

  it("tells of a blocked placement once, though the views of two Ticks list it", () => {
    const match = blockedBarracks();
    const tick = getPlayerView(match, 0).tick;
    expect(blockedPlacementNews(getPlayerView(match, 0), null)).toBe(tick);
    expect(blockedPlacementNews(getPlayerView(match, 0), tick)).toBeNull();
    advanceTick(match);
    expect(getPlayerView(match, 0).blockedPlacements).toHaveLength(1);
    expect(blockedPlacementNews(getPlayerView(match, 0), tick)).toBeNull();
    // Seen first only after the Tick: still told.
    expect(blockedPlacementNews(getPlayerView(match, 0), null)).toBe(tick);
  });

  it("tells of a later one after an earlier one was told, and nothing to the other Player", () => {
    const match = blockedBarracks();
    const view = getPlayerView(match, 0);
    expect(blockedPlacementNews(view, view.tick - 500)).toBe(view.tick);
    expect(blockedPlacementNews(getPlayerView(match, 1), null)).toBeNull();
  });

  it("says what the Simulation says of a spot it rejects for the same reason", () => {
    const match = readyBarracks();
    const onHq = issueCommand(match, 0, { type: "placeBuilding", at: { x: 1, y: 1 } });
    expect(onHq).toEqual({ ok: false, reason: BLOCKED_PLACEMENT_HINT.toLowerCase() });
    expect(BLOCKED_PLACEMENT_HINT).toBe("Something is in the way");
  });
});
