import { describe, expect, it } from "vitest";
import {
  BUILDING_STATS,
  type BuildingKind,
  canPlaceBuilding,
  type CellPos,
  ECONOMY,
  getMatchStatus,
  getPlayerView,
  HQ_BUILDS,
  issueCommand,
  type Match,
  type PlayerId,
  TICKS_PER_SECOND,
  UNIT_STATS,
} from "./index";
import {
  addTestBuilding,
  addTestUnit,
  at,
  removeTestBuilding,
  run,
  runUntil,
  setTestBuildingHp,
  stage,
} from "./testing/setup";
import { anchorsPlacement, PLACEMENT, placementGap, powerDraw, powerSupply } from "./tuning";

// stage() is an open 50 by 40 Map with the starting bases in its corners:
// Player 0's HQ covers (0..2, 0..2) and its Refinery (4..6, 0..1).

/** The Building of that Player with its top-left Cell there, as its owner sees it. */
const buildingAt = (match: Match, owner: PlayerId, cell: CellPos) =>
  getPlayerView(match, owner).buildings.find((b) => b.owner === owner && b.x === cell.x && b.y === cell.y);

const own = (match: Match, owner: PlayerId, kind: BuildingKind) =>
  getPlayerView(match, owner).buildings.find((b) => b.owner === owner && b.kind === kind)!;

/** Adds a Wall and returns its id. */
function wall(match: Match, owner: PlayerId, x: number, y: number): number {
  addTestBuilding(match, owner, "wall", { x, y });
  return buildingAt(match, owner, { x, y })!.id;
}

const cellOf = (match: Match, unitId: number): CellPos => {
  const p = at(match, unitId);
  return { x: Math.floor(p.x), y: Math.floor(p.y) };
};

describe("the Wall", () => {
  it("is the seventh Building the HQ builds: 50 Credits, 1 second, one Cell, 300 health", () => {
    expect(HQ_BUILDS).toEqual(["refinery", "barracks", "vehicleFactory", "turret", "hospital", "powerPlant", "wall"]);
    const match = stage();
    expect(issueCommand(match, 0, { type: "startBuilding", kind: "wall" })).toEqual({ ok: true });
    expect(getPlayerView(match, 0).credits).toBe(ECONOMY.startingCredits - 50);
    run(match, TICKS_PER_SECOND - 1);
    expect(getPlayerView(match, 0).production).toMatchObject({ kind: "wall", ready: false });
    run(match, 1);
    expect(getPlayerView(match, 0).production).toMatchObject({ kind: "wall", ready: true });
    expect(issueCommand(match, 0, { type: "placeBuilding", at: { x: 4, y: 4 } })).toEqual({ ok: true });
    expect(buildingAt(match, 0, { x: 4, y: 4 })).toMatchObject({ kind: "wall", width: 1, height: 1, hp: 300, maxHp: 300 });
  });

  it("is unarmed, and neither supplies nor draws power: the power numbers stay as they were when one is placed", () => {
    const match = stage();
    const before = getPlayerView(match, 0).power;
    wall(match, 0, 4, 4);
    run(match, 1);
    expect(getPlayerView(match, 0).power).toEqual(before);
    expect([powerSupply("wall"), powerDraw("wall"), BUILDING_STATS.wall.damage]).toEqual([0, 0, 0]);
  });

  it("is sold like any Building, for half its cost", () => {
    const match = stage();
    const id = wall(match, 0, 4, 4);
    expect(issueCommand(match, 0, { type: "sell", buildingId: id })).toEqual({ ok: true });
    expect(getPlayerView(match, 0).credits).toBe(ECONOMY.startingCredits + 25);
    expect(buildingAt(match, 0, { x: 4, y: 4 })).toBeUndefined();
  });
});

describe("a line of Walls", () => {
  /** Player 0's Walls down column 20, rows 15 to 25. */
  function line(match: Match): void {
    for (let y = 15; y <= 25; y++) wall(match, 0, 20, y);
  }

  it.each([0, 1] as const)("is gone round by a Unit of Player %i sent past it, which never stands on a Wall's Cell", (owner) => {
    const match = stage();
    line(match);
    const raider = addTestUnit(match, owner, "raider", { x: 18, y: 20 });
    expect(issueCommand(match, owner, { type: "move", unitIds: [raider], target: { x: 22, y: 20 } }).ok).toBe(true);
    let wentRoundAnEnd = false;
    for (let t = 0; t < 400; t++) {
      run(match, 1);
      const cell = cellOf(match, raider);
      expect(cell.x === 20 && cell.y >= 15 && cell.y <= 25, `Tick ${t}: on a Wall at ${cell.x},${cell.y}`).toBe(false);
      if (cell.x === 20) wentRoundAnEnd = true;
    }
    expect(wentRoundAnEnd).toBe(true);
    expect(at(match, raider)).toEqual({ x: 22.5, y: 20.5 });
  });

  it("closed into a ring leaves no way through: a Unit sent inside stays outside, and one inside stays in", () => {
    const match = stage();
    // A ring round the Cells (29..30, 20), with its corners closed too: Units step cornerwise.
    for (let x = 28; x <= 31; x++) for (const y of [19, 21]) wall(match, 0, x, y);
    for (const x of [28, 31]) wall(match, 0, x, 20);
    // Unarmed, so the two do not fight over the Wall between them.
    const outside = addTestUnit(match, 1, "medic", { x: 24, y: 20 });
    const inside = addTestUnit(match, 0, "medic", { x: 29, y: 20 });
    issueCommand(match, 1, { type: "move", unitIds: [outside], target: { x: 30, y: 20 } });
    issueCommand(match, 0, { type: "move", unitIds: [inside], target: { x: 40, y: 20 } });
    const inRing = (c: CellPos) => c.y === 20 && (c.x === 29 || c.x === 30);
    const onRing = (c: CellPos) => c.x >= 28 && c.x <= 31 && c.y >= 19 && c.y <= 21 && !inRing(c);
    for (let t = 0; t < 300; t++) {
      run(match, 1);
      const [o, i] = [cellOf(match, outside), cellOf(match, inside)];
      expect(inRing(o) || onRing(o), `Tick ${t}: the Unit outside is at ${o.x},${o.y}`).toBe(false);
      expect(inRing(i), `Tick ${t}: the Unit inside is at ${i.x},${i.y}`).toBe(true);
    }
  });

  it("does not stop shots: a Turret behind its own Wall hits an enemy Unit on the far side", () => {
    const match = stage();
    addTestBuilding(match, 0, "turret", { x: 20, y: 20 });
    wall(match, 0, 21, 20);
    const harvester = addTestUnit(match, 1, "harvester", { x: 23, y: 20 });
    run(match, 1);
    const seen = getPlayerView(match, 1).units.find((u) => u.id === harvester)!;
    expect(seen.hp).toBe(UNIT_STATS.harvester.maxHp - BUILDING_STATS.turret.damage);
  });
});

describe("Victory and Walls", () => {
  /** Player 1 left with nothing but its HQ and one Building of that kind. */
  function withHqAnd(kind: BuildingKind): { match: Match; hq: number } {
    const match = stage();
    removeTestBuilding(match, own(match, 1, "refinery").id);
    addTestBuilding(match, 1, kind, { x: 40, y: 30 });
    return { match, hq: own(match, 1, "hq").id };
  }

  it("a Player whose only Buildings left are Walls has lost", () => {
    const { match, hq } = withHqAnd("wall");
    run(match, 1);
    expect(getMatchStatus(match)).toEqual({ state: "running" });
    removeTestBuilding(match, hq);
    run(match, 1);
    expect(getMatchStatus(match)).toEqual({ state: "victory", winner: 0 });
  });

  it("a Player left with any other Building plays on", () => {
    const { match, hq } = withHqAnd("turret");
    removeTestBuilding(match, hq);
    run(match, 1);
    expect(getMatchStatus(match)).toEqual({ state: "running" });
  });
});

describe("firing at a Wall", () => {
  const ROW = 20;
  const hpOf = (match: Match, id: number) => getPlayerView(match, 1).buildings.find((b) => b.id === id)!.hp;

  it("an idle Rifleman beside an enemy Wall does not fire at it", () => {
    const match = stage();
    const id = wall(match, 1, 21, ROW);
    addTestUnit(match, 0, "rifleman", { x: 20, y: ROW });
    run(match, 3 * UNIT_STATS.rifleman.reloadTicks);
    expect(getPlayerView(match, 0).buildings.find((b) => b.id === id)).toMatchObject({ kind: "wall", remembered: false });
    expect(getPlayerView(match, 0).shots).toEqual([]);
    expect(hpOf(match, id)).toBe(300);
  });

  it("a Unit on an Attack-move walks past an enemy Wall in range without firing, and arrives", () => {
    const match = stage();
    const id = wall(match, 1, 22, ROW - 1);
    const rifleman = addTestUnit(match, 0, "rifleman", { x: 18, y: ROW });
    issueCommand(match, 0, { type: "attackMove", unitIds: [rifleman], target: { x: 26, y: ROW } });
    // 8 Cells on open ground at the Rifleman's speed, with no stop on the way.
    const ticks = runUntil(match, () => at(match, rifleman).x === 26.5);
    expect(ticks).toBeLessThanOrEqual(Math.ceil((8 / UNIT_STATS.rifleman.speed) * TICKS_PER_SECOND) + 1);
    expect(hpOf(match, id)).toBe(300);
  });

  it("a Turret beside an enemy Wall does not fire at it", () => {
    const match = stage();
    const id = wall(match, 1, 21, ROW);
    addTestBuilding(match, 0, "turret", { x: 20, y: ROW });
    run(match, 3 * BUILDING_STATS.turret.reloadTicks);
    expect(getPlayerView(match, 0).shots).toEqual([]);
    expect(hpOf(match, id)).toBe(300);
  });

  it("an attack Command on a Wall is accepted, and the Unit fires at it until it is gone", () => {
    const match = stage();
    const id = wall(match, 1, 21, ROW);
    const rifleman = addTestUnit(match, 0, "rifleman", { x: 20, y: ROW });
    expect(issueCommand(match, 0, { type: "attack", unitIds: [rifleman], targetId: id })).toEqual({ ok: true });
    run(match, 1);
    expect(hpOf(match, id)).toBe(300 - UNIT_STATS.rifleman.damage);
    setTestBuildingHp(match, id, 1);
    run(match, UNIT_STATS.rifleman.reloadTicks);
    expect(getPlayerView(match, 1).buildings.some((b) => b.id === id)).toBe(false);
  });

  it("an idle Rifleman still fires at any other enemy Building beside it", () => {
    const match = stage();
    addTestBuilding(match, 1, "barracks", { x: 21, y: ROW });
    addTestUnit(match, 0, "rifleman", { x: 20, y: ROW });
    run(match, 1);
    expect(own(match, 1, "barracks").hp).toBe(BUILDING_STATS.barracks.maxHp - UNIT_STATS.rifleman.damage);
  });
});

describe("placing with Walls", () => {
  /** Makes a finished Building of that kind wait at Player 0's HQ to be placed. */
  function finished(match: Match, kind: BuildingKind): void {
    expect(issueCommand(match, 0, { type: "startBuilding", kind })).toEqual({ ok: true });
    run(match, BUILDING_STATS[kind].buildTicks);
  }

  it("a Barracks cannot be placed by counting its gap from a Wall", () => {
    const match = stage();
    // A Rifleman explores the ground out there; the Wall alone is the only own Building near it.
    addTestUnit(match, 0, "rifleman", { x: 22, y: 22 });
    wall(match, 0, 20, 20);
    finished(match, "barracks");
    expect(canPlaceBuilding(getPlayerView(match, 0), "barracks", { x: 21, y: 20 })).toBe(false);
    expect(issueCommand(match, 0, { type: "placeBuilding", at: { x: 21, y: 20 } })).toEqual({
      ok: false,
      reason: "too far from own Buildings",
    });
    // The same spot beside a Turret is fine.
    addTestBuilding(match, 0, "turret", { x: 20, y: 21 });
    expect(canPlaceBuilding(getPlayerView(match, 0), "barracks", { x: 21, y: 20 })).toBe(true);
    expect(anchorsPlacement("wall")).toBe(false);
    expect(anchorsPlacement("turret")).toBe(true);
  });

  it("a Wall may be placed up to 6 Cells from an own Building that is not a Wall, and no farther", () => {
    expect(placementGap("wall")).toBe(6);
    expect(placementGap("barracks")).toBe(PLACEMENT.maxGap);
    const match = stage();
    addTestBuilding(match, 0, "turret", { x: 15, y: 15 });
    addTestUnit(match, 0, "rifleman", { x: 24, y: 17 });
    finished(match, "wall");
    // The Turret's footprint ends at x = 16, so a Wall at x = 22 leaves 6 Cells between and one at 23 leaves 7.
    const view = getPlayerView(match, 0);
    expect(canPlaceBuilding(view, "wall", { x: 23, y: 15 })).toBe(false);
    expect(canPlaceBuilding(view, "wall", { x: 22, y: 15 })).toBe(true);
    expect(canPlaceBuilding(view, "barracks", { x: 22, y: 15 })).toBe(false);
    expect(issueCommand(match, 0, { type: "placeBuilding", at: { x: 23, y: 15 } }).ok).toBe(false);
    expect(issueCommand(match, 0, { type: "placeBuilding", at: { x: 22, y: 15 } })).toEqual({ ok: true });
    // A Wall is no place to count from for the next Wall either: a line cannot creep across the Map.
    run(match, 1);
    expect(canPlaceBuilding(getPlayerView(match, 0), "wall", { x: 23, y: 15 })).toBe(false);
  });
});

describe("a Wall and the rules every Building follows", () => {
  it("a Mechanic Repairs a damaged Wall to full health", () => {
    const match = stage();
    const id = wall(match, 0, 20, 20);
    setTestBuildingHp(match, id, 100);
    const mechanic = addTestUnit(match, 0, "mechanic", { x: 18, y: 20 });
    expect(issueCommand(match, 0, { type: "tend", unitIds: [mechanic], targetId: id })).toEqual({ ok: true });
    runUntil(match, () => buildingAt(match, 0, { x: 20, y: 20 })!.hp === 300);
  });

  it("a Fogged Wall shows as last seen: its kind, place and health, though it has since gone", () => {
    const match = stage();
    const id = wall(match, 1, 21, 20);
    setTestBuildingHp(match, id, 120);
    const raider = addTestUnit(match, 0, "raider", { x: 20, y: 20 });
    run(match, 1);
    expect(getPlayerView(match, 0).buildings.find((b) => b.id === id)).toMatchObject({ remembered: false });
    issueCommand(match, 0, { type: "move", unitIds: [raider], target: { x: 5, y: 20 } });
    runUntil(match, () => at(match, raider).x === 5.5);
    removeTestBuilding(match, id);
    run(match, 1);
    expect(getPlayerView(match, 0).buildings.find((b) => b.id === id)).toMatchObject({
      kind: "wall",
      x: 21,
      y: 20,
      hp: 120,
      remembered: true,
    });
  });
});
