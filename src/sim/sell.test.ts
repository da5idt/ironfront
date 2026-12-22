import { describe, expect, it } from "vitest";
import {
  BUILDING_STATS,
  type BuildingKind,
  createMatch,
  ECONOMY,
  getMatchStatus,
  getPlayerView,
  issueCommand,
  type Match,
  type PlayerId,
  UNIT_STATS,
} from "./index";
import { openMap, testMap } from "./testing/maps";
import {
  addTestBuilding,
  addTestUnit,
  removeTestBuilding,
  run,
  runUntil,
  setTestBuildingHp,
  setTestCredits,
  snapshot,
} from "./testing/setup";

// openMap(30, 30): Player 0's HQ covers (0..2, 0..2) and its Refinery (4..6, 0..1);
// Player 1's HQ covers (27..29, 27..29) and its Refinery (23..25, 28..29).

const own = (match: Match, owner: PlayerId, kind: BuildingKind) =>
  getPlayerView(match, owner).buildings.find((b) => b.owner === owner && b.kind === kind)!;

const sell = (match: Match, buildingId: number, player: PlayerId = 0) =>
  issueCommand(match, player, { type: "sell", buildingId });

/** A Match in which Player 0 also has a Barracks at (0..1, 6..7); returns its id. */
function withBarracks(): { match: Match; barracks: number } {
  const match = createMatch(openMap(30, 30), 1);
  addTestBuilding(match, 0, "barracks", { x: 0, y: 6 });
  return { match, barracks: own(match, 0, "barracks").id };
}

describe("the Sell Command", () => {
  it("removes the Building at once and adds half its cost to Credits", () => {
    const { match, barracks } = withBarracks();
    expect(sell(match, barracks)).toEqual({ ok: true });
    const view = getPlayerView(match, 0);
    // A Barracks costs 400, so 200 come back.
    expect(BUILDING_STATS.barracks.cost).toBe(400);
    expect(view.credits).toBe(ECONOMY.startingCredits + 200);
    expect(view.buildings.some((b) => b.id === barracks)).toBe(false);
  });

  it("takes the Building out of the other Player's view on that Tick, where that Player was looking", () => {
    const { match, barracks } = withBarracks();
    addTestUnit(match, 1, "rifleman", { x: 3, y: 7 });
    run(match, 1);
    expect(getPlayerView(match, 1).buildings.find((b) => b.id === barracks)).toMatchObject({ remembered: false });
    sell(match, barracks);
    run(match, 1);
    expect(getPlayerView(match, 1).buildings.some((b) => b.id === barracks)).toBe(false);
  });

  it("frees its Cells: a new Building can be placed where it stood", () => {
    const { match, barracks } = withBarracks();
    issueCommand(match, 0, { type: "startBuilding", kind: "barracks" });
    run(match, BUILDING_STATS.barracks.buildTicks);
    expect(issueCommand(match, 0, { type: "placeBuilding", at: { x: 0, y: 6 } }).ok).toBe(false);
    sell(match, barracks);
    expect(issueCommand(match, 0, { type: "placeBuilding", at: { x: 0, y: 6 } })).toEqual({ ok: true });
    expect(getPlayerView(match, 0).buildings).toContainEqual(expect.objectContaining({ kind: "barracks", x: 0, y: 6 }));
  });

  it("refunds the Units still queued in it in full, on top of half the Building's cost", () => {
    const { match, barracks } = withBarracks();
    for (let i = 0; i < 3; i++) issueCommand(match, 0, { type: "train", buildingId: barracks, kind: "rifleman" });
    // Part of the way through the first one: it is refunded whole all the same.
    run(match, Math.floor(UNIT_STATS.rifleman.trainTicks / 2));
    expect(getPlayerView(match, 0).credits).toBe(ECONOMY.startingCredits - 3 * UNIT_STATS.rifleman.cost);
    sell(match, barracks);
    expect(getPlayerView(match, 0).credits).toBe(ECONOMY.startingCredits + 200);
    // Nobody steps out of a Building that is gone.
    const units = getPlayerView(match, 0).units.length;
    run(match, UNIT_STATS.rifleman.trainTicks * 3);
    expect(getPlayerView(match, 0).units.length).toBe(units);
  });

  it("is rejected for the HQ, and nothing changes", () => {
    const { match } = withBarracks();
    const before = snapshot(match);
    expect(sell(match, own(match, 0, "hq").id)).toEqual({ ok: false, reason: "the HQ cannot be sold" });
    expect(snapshot(match)).toBe(before);
  });

  it("is rejected for the other Player's Building, a Unit's id and an id nothing has, all with the same reason", () => {
    const { match, barracks } = withBarracks();
    const rifleman = addTestUnit(match, 0, "rifleman", { x: 5, y: 8 });
    run(match, 1);
    const before = snapshot(match);
    const refused = { ok: false, reason: "not an own Building" };
    // Seen or not, the other Player's Building gets the same answer as an id that names nothing, so the answer gives nothing away.
    expect(sell(match, own(match, 1, "refinery").id)).toEqual(refused);
    expect(sell(match, barracks, 1)).toEqual(refused);
    expect(sell(match, rifleman)).toEqual(refused);
    expect(sell(match, 9999)).toEqual(refused);
    expect(snapshot(match)).toBe(before);
  });

  it("cannot be given twice for one Building", () => {
    const { match, barracks } = withBarracks();
    sell(match, barracks);
    expect(sell(match, barracks).ok).toBe(false);
    expect(getPlayerView(match, 0).credits).toBe(ECONOMY.startingCredits + 200);
  });

  it("ends the Match when it was the Player's last Building, as destroying it would", () => {
    const match = createMatch(openMap(30, 30), 1);
    // The HQ was destroyed earlier; the Refinery is all Player 0 has left.
    removeTestBuilding(match, own(match, 0, "hq").id);
    expect(sell(match, own(match, 0, "refinery").id)).toEqual({ ok: true });
    expect(getMatchStatus(match)).toEqual({ state: "running" });
    run(match, 1);
    expect(getMatchStatus(match)).toEqual({ state: "victory", winner: 1 });
  });

  it("gives back half the cost whatever the Building's health", () => {
    const { match, barracks } = withBarracks();
    setTestBuildingHp(match, barracks, 1);
    sell(match, barracks);
    expect(getPlayerView(match, 0).credits).toBe(ECONOMY.startingCredits + 200);
  });

  it("leaves Units with work at the sold Building standing, without an error", () => {
    const { match, barracks } = withBarracks();
    setTestBuildingHp(match, barracks, 100);
    setTestCredits(match, 0, 0);
    const mechanic = addTestUnit(match, 0, "mechanic", { x: 2, y: 8 });
    const attacker = addTestUnit(match, 1, "rifleman", { x: 4, y: 7 });
    run(match, 1);
    expect(issueCommand(match, 0, { type: "tend", unitIds: [mechanic], targetId: barracks }).ok).toBe(true);
    expect(issueCommand(match, 1, { type: "attack", unitIds: [attacker], targetId: barracks }).ok).toBe(true);
    issueCommand(match, 0, { type: "setRallyPoint", buildingId: barracks, target: { x: 8, y: 8 } });
    run(match, 3);
    sell(match, barracks);
    run(match, 40);
    expect(getPlayerView(match, 0).buildings.some((b) => b.id === barracks)).toBe(false);
    expect(getPlayerView(match, 0).units.some((u) => u.id === mechanic)).toBe(true);
    expect(issueCommand(match, 0, { type: "setRallyPoint", buildingId: barracks, target: { x: 9, y: 9 } }).ok).toBe(false);
  });

  it("sends Harvesters on to another Refinery when theirs is sold", () => {
    // One Ore Cell at (5,7), a few Cells below Player 0's Refinery; a second Refinery far below it, at (0..2, 16..17).
    const rows = Array.from({ length: 30 }, (_, y) => (y === 7 ? ".....*" + ".".repeat(24) : ".".repeat(30)));
    const match = createMatch(testMap(rows), 1);
    addTestBuilding(match, 0, "refinery", { x: 0, y: 16 });
    const [first, second] = getPlayerView(match, 0).buildings.filter((b) => b.owner === 0 && b.kind === "refinery");
    const harvester = () => getPlayerView(match, 0).units.find((u) => u.owner === 0 && u.kind === "harvester")!;
    runUntil(match, () => harvester().cargo >= ECONOMY.harvesterCapacity);
    // Full, and on its way up from the Ore to the first Refinery, much the nearer of the two.
    runUntil(match, () => harvester().y < 5);
    expect(sell(match, first!.id)).toEqual({ ok: true });
    const credits = getPlayerView(match, 0).credits;

    runUntil(match, () => harvester().cargo === 0);
    expect(getPlayerView(match, 0).credits).toBe(credits + ECONOMY.harvesterCapacity * ECONOMY.creditsPerOre);
    // It emptied beside the second Refinery: in a Cell touching its footprint.
    const at = { x: Math.floor(harvester().x), y: Math.floor(harvester().y) };
    expect(at.x).toBeLessThanOrEqual(second!.x + second!.width);
    expect(at.y).toBeGreaterThanOrEqual(second!.y - 1);
    expect(at.y).toBeLessThanOrEqual(second!.y + second!.height);
  });
});

describe("a sale in the Player view", () => {
  it("is listed for the seller in the view of the Tick it happened in and of no later Tick", () => {
    const { match, barracks } = withBarracks();
    expect(getPlayerView(match, 0).sales).toEqual([]);
    const tick = getPlayerView(match, 0).tick;
    sell(match, barracks);
    const sale = { buildingId: barracks, kind: "barracks", owner: 0, x: 0, y: 6, width: 2, height: 2, tick };
    expect(getPlayerView(match, 0).sales).toEqual([sale]);
    run(match, 1);
    expect(getPlayerView(match, 0).sales).toEqual([sale]);
    run(match, 1);
    expect(getPlayerView(match, 0).sales).toEqual([]);
  });

  it("is listed for the other Player only where that Player sees the Cells it stood on", () => {
    const { match, barracks } = withBarracks();
    sell(match, barracks);
    run(match, 1);
    expect(getPlayerView(match, 1).sales).toEqual([]);

    const seen = withBarracks();
    addTestUnit(seen.match, 1, "rifleman", { x: 3, y: 7 });
    run(seen.match, 1);
    sell(seen.match, seen.barracks);
    run(seen.match, 1);
    expect(getPlayerView(seen.match, 1).sales).toMatchObject([{ buildingId: seen.barracks, kind: "barracks", owner: 0 }]);
  });

  it("is gone from both views on the Command, before a Tick has run, where the other Player sees its Cells", () => {
    const { match, barracks } = withBarracks();
    addTestUnit(match, 1, "rifleman", { x: 3, y: 7 });
    run(match, 1);
    expect(getPlayerView(match, 1).buildings.find((b) => b.id === barracks)).toMatchObject({ remembered: false });
    sell(match, barracks);
    for (const player of [0, 1] as const) {
      const view = getPlayerView(match, player);
      expect(view.buildings.some((b) => b.id === barracks), `Player ${player}`).toBe(false);
      expect(view.sales.map((s) => s.buildingId), `Player ${player}`).toEqual([barracks]);
    }
  });

  it("keeps a Building sold out of the other Player's sight in that Player's view as remembered", () => {
    const { match, barracks } = withBarracks();
    const scout = addTestUnit(match, 1, "rifleman", { x: 3, y: 7 });
    run(match, 1);
    issueCommand(match, 1, { type: "move", unitIds: [scout], target: { x: 20, y: 20 } });
    run(match, 200);
    sell(match, barracks);
    expect(getPlayerView(match, 1).buildings.find((b) => b.id === barracks)).toMatchObject({ remembered: true });
    run(match, 1);
    expect(getPlayerView(match, 1).buildings.find((b) => b.id === barracks)).toMatchObject({ remembered: true });
  });
});
