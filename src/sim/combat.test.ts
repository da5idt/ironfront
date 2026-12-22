import { describe, expect, it } from "vitest";
import {
  advanceTick,
  BUILDING_STATS,
  createMatch,
  getPlayerView,
  issueCommand,
  type Match,
  TICKS_PER_SECOND,
  UNIT_STATS,
  type UnitKind,
  type UnitView,
} from "./index";
import { openMap, testMap } from "./testing/maps";
import { addTestBuilding, addTestUnit, removeTestBuilding, setTestUnitHp } from "./testing/setup";

// Reads each Unit from its owner's view: a Player always sees its own Units,
// while Fog of War may hide an enemy target from the attacker.
const find = (match: Match, id: number): UnitView | undefined =>
  getPlayerView(match, 0).units.find((u) => u.id === id && u.owner === 0) ??
  getPlayerView(match, 1).units.find((u) => u.id === id && u.owner === 1);

function run(match: Match, ticks: number): void {
  for (let t = 0; t < ticks; t++) advanceTick(match);
}

/**
 * An unarmed Player 0 Harvester beside a far target, so Player 0 can see (and
 * so attack) it without anyone else firing. With no Ore on the Map it stays put.
 */
const spotter = (match: Match, cell: { x: number; y: number }) => addTestUnit(match, 0, "harvester", cell);

describe("the attack Command", () => {
  it("fires on reload until the target dies, then removes it", () => {
    const match = createMatch(openMap(20, 20), 1);
    const raider = addTestUnit(match, 0, "raider", { x: 5, y: 10 });
    const target = addTestUnit(match, 1, "rifleman", { x: 8, y: 10 });
    expect(issueCommand(match, 0, { type: "attack", unitIds: [raider], targetId: target })).toEqual({ ok: true });
    // Raider: 10 damage every 12 Ticks against 50 health is 5 shots, the first at once.
    run(match, 1);
    expect(find(match, target)!.hp).toBe(40);
    run(match, 47);
    expect(find(match, target)!.hp).toBe(10);
    run(match, 1);
    expect(find(match, target)).toBeUndefined();
    // With its target gone the Raider goes idle and stays put.
    const at = find(match, raider)!;
    run(match, 40);
    expect(find(match, raider)!.x).toBe(at.x);
  });

  it("chases a target out of range, then stands and fires once in range", () => {
    const match = createMatch(openMap(20, 20), 1);
    const rifleman = addTestUnit(match, 0, "rifleman", { x: 2, y: 10 });
    const harvester = addTestUnit(match, 1, "harvester", { x: 12, y: 10 });
    spotter(match, { x: 12, y: 8 });
    expect(issueCommand(match, 0, { type: "attack", unitIds: [rifleman], targetId: harvester })).toEqual({ ok: true });
    run(match, 20);
    expect(find(match, harvester)!.hp).toBe(UNIT_STATS.harvester.maxHp);
    run(match, 6 * TICKS_PER_SECOND);
    const r = find(match, rifleman)!;
    expect(12.5 - r.x).toBeLessThanOrEqual(UNIT_STATS.rifleman.range);
    expect(12.5 - r.x).toBeGreaterThan(UNIT_STATS.rifleman.range - 0.2);
    expect(find(match, harvester)!.hp).toBeLessThan(UNIT_STATS.harvester.maxHp);
    run(match, 20);
    expect(find(match, rifleman)!.x).toBe(r.x);
  });

  it("follows a target that walks away", () => {
    const match = createMatch(openMap(30, 20), 1);
    const raider = addTestUnit(match, 0, "raider", { x: 2, y: 10 });
    const harvester = addTestUnit(match, 1, "harvester", { x: 8, y: 10 });
    issueCommand(match, 1, { type: "move", unitIds: [harvester], target: { x: 25, y: 10 } });
    issueCommand(match, 0, { type: "attack", unitIds: [raider], targetId: harvester });
    run(match, 4 * TICKS_PER_SECOND);
    const r = find(match, raider)!;
    const h = find(match, harvester)!;
    expect(Math.hypot(h.x - r.x, h.y - r.y)).toBeLessThanOrEqual(UNIT_STATS.raider.range);
    expect(h.hp).toBeLessThan(UNIT_STATS.harvester.maxHp);
  });

  it("gives up on a target it cannot reach", () => {
    const rows = Array.from({ length: 20 }, () => ".........~~~~~~~~.............");
    const match = createMatch(testMap(rows), 1);
    const rifleman = addTestUnit(match, 0, "rifleman", { x: 2, y: 10 });
    const harvester = addTestUnit(match, 1, "harvester", { x: 18, y: 10 });
    spotter(match, { x: 18, y: 8 });
    issueCommand(match, 0, { type: "attack", unitIds: [rifleman], targetId: harvester });
    run(match, 10 * TICKS_PER_SECOND);
    const at = find(match, rifleman)!;
    expect(at.x).toBeLessThan(9);
    run(match, 20);
    expect(find(match, rifleman)!.x).toBe(at.x);
    expect(find(match, harvester)!.hp).toBe(UNIT_STATS.harvester.maxHp);
  });

  // In single file towards the target, so they would all reach range at the same spot.
  it.each([
    { approach: "along a row", file: [1, 2, 3, 4].map((x) => ({ x, y: 10 })), target: { x: 14, y: 10 } },
    { approach: "on a diagonal", file: [6, 7, 8, 9].map((x) => ({ x, y: x })), target: { x: 19, y: 19 } },
  ])("spreads several attackers coming $approach over distinct Cells in range", ({ file, target }) => {
    const match = createMatch(openMap(30, 30), 1);
    const riflemen = file.map((cell) => addTestUnit(match, 0, "rifleman", cell));
    const harvester = addTestUnit(match, 1, "harvester", target);
    spotter(match, { x: target.x, y: target.y - 2 });
    expect(issueCommand(match, 0, { type: "attack", unitIds: riflemen, targetId: harvester })).toEqual({ ok: true });
    run(match, 12 * TICKS_PER_SECOND);
    const at = riflemen.map((id) => find(match, id)!);
    const tx = target.x + 0.5;
    const ty = target.y + 0.5;
    for (const r of at) expect(Math.hypot(tx - r.x, ty - r.y)).toBeLessThanOrEqual(UNIT_STATS.rifleman.range);
    expect(new Set(at.map((r) => `${Math.floor(r.x)},${Math.floor(r.y)}`)).size).toBe(4);
    // Not just in different Cells but apart, so none is drawn on top of another.
    for (const a of at) for (const b of at) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(0.9);
    run(match, 20);
    expect(riflemen.map((id) => find(match, id)!)).toEqual(at.map((r) => ({ ...r, prevX: r.x, prevY: r.y })));
    expect(find(match, harvester)!.hp).toBeLessThan(UNIT_STATS.harvester.maxHp - 4 * UNIT_STATS.rifleman.damage);
  });

  it("rejects own, unknown and unarmed attacks, changing nothing", () => {
    const match = createMatch(openMap(20, 20), 1);
    const mine = addTestUnit(match, 0, "rifleman", { x: 2, y: 10 });
    const myHarvester = addTestUnit(match, 0, "harvester", { x: 3, y: 10 });
    const enemy = addTestUnit(match, 1, "harvester", { x: 12, y: 10 });
    const before = JSON.stringify(getPlayerView(match, 0));
    expect(issueCommand(match, 0, { type: "attack", unitIds: [mine], targetId: myHarvester }).ok).toBe(false);
    expect(issueCommand(match, 0, { type: "attack", unitIds: [mine], targetId: 999 }).ok).toBe(false);
    expect(issueCommand(match, 0, { type: "attack", unitIds: [myHarvester], targetId: enemy }).ok).toBe(false);
    expect(issueCommand(match, 0, { type: "attack", unitIds: [enemy], targetId: mine }).ok).toBe(false);
    expect(JSON.stringify(getPlayerView(match, 0))).toBe(before);
  });

  it("records each shot in the view for one Tick, so drawing can show a tracer", () => {
    const match = createMatch(openMap(20, 20), 1);
    const raider = addTestUnit(match, 0, "raider", { x: 5, y: 10 });
    const target = addTestUnit(match, 1, "harvester", { x: 8, y: 10 });
    issueCommand(match, 0, { type: "attack", unitIds: [raider], targetId: target });
    run(match, 1);
    expect(getPlayerView(match, 0).shots).toEqual([{ fromX: 5.5, fromY: 10.5, toX: 8.5, toY: 10.5, tick: 0 }]);
    run(match, 1);
    expect(getPlayerView(match, 0).shots).toEqual([]);
  });
});

describe("shots under Fog of War", () => {
  it("show a hidden shooter's shot only as an impact, never where it came from", () => {
    const match = createMatch(openMap(20, 20), 1);
    // The Harvester sees 3 Cells; the Raider fires from 4 away, out of its sight.
    const harvester = addTestUnit(match, 0, "harvester", { x: 5, y: 10 });
    const raider = addTestUnit(match, 1, "raider", { x: 9, y: 10 });
    expect(issueCommand(match, 1, { type: "attack", unitIds: [raider], targetId: harvester })).toEqual({ ok: true });
    run(match, 1);
    expect(getPlayerView(match, 0).units.some((u) => u.id === raider)).toBe(false);
    expect(getPlayerView(match, 0).shots).toEqual([{ fromX: 5.5, fromY: 10.5, toX: 5.5, toY: 10.5, tick: 0 }]);
    expect(getPlayerView(match, 1).shots).toEqual([{ fromX: 9.5, fromY: 10.5, toX: 5.5, toY: 10.5, tick: 0 }]);
  });
});

describe("attacking only what the Player can see", () => {
  it("rejects an attack on an enemy Unit out of sight, changing nothing", () => {
    const match = createMatch(openMap(20, 20), 1);
    const rifleman = addTestUnit(match, 0, "rifleman", { x: 2, y: 10 });
    const hidden = addTestUnit(match, 1, "harvester", { x: 12, y: 10 });
    const before = JSON.stringify(getPlayerView(match, 0));
    expect(issueCommand(match, 0, { type: "attack", unitIds: [rifleman], targetId: hidden }).ok).toBe(false);
    expect(JSON.stringify(getPlayerView(match, 0))).toBe(before);
  });

  it("drops a chase when the target walks out of sight", () => {
    const match = createMatch(openMap(40, 20), 1);
    const rifleman = addTestUnit(match, 0, "rifleman", { x: 10, y: 10 });
    const raider = addTestUnit(match, 1, "raider", { x: 14, y: 10 });
    issueCommand(match, 1, { type: "move", unitIds: [raider], target: { x: 38, y: 10 } });
    expect(issueCommand(match, 0, { type: "attack", unitIds: [rifleman], targetId: raider })).toEqual({ ok: true });
    // The Raider is far faster, so the Rifleman loses sight of it and stops.
    run(match, 4 * TICKS_PER_SECOND);
    const at = find(match, rifleman)!;
    run(match, 2 * TICKS_PER_SECOND);
    expect(find(match, rifleman)!.x).toBe(at.x);
    expect(at.x).toBeLessThan(15);
  });
});

describe("the stop Command", () => {
  it("halts a chase and the attack with it", () => {
    const match = createMatch(openMap(20, 20), 1);
    const rifleman = addTestUnit(match, 0, "rifleman", { x: 2, y: 10 });
    const harvester = addTestUnit(match, 1, "harvester", { x: 14, y: 10 });
    spotter(match, { x: 14, y: 8 });
    issueCommand(match, 0, { type: "attack", unitIds: [rifleman], targetId: harvester });
    run(match, 20);
    expect(issueCommand(match, 0, { type: "stop", unitIds: [rifleman] })).toEqual({ ok: true });
    const at = find(match, rifleman)!;
    run(match, 10 * TICKS_PER_SECOND);
    expect(find(match, rifleman)!.x).toBe(at.x);
    expect(find(match, harvester)!.hp).toBe(UNIT_STATS.harvester.maxHp);
  });
});

describe("idle Units", () => {
  it("return fire on an attacker in range", () => {
    const match = createMatch(openMap(20, 20), 1);
    const raider = addTestUnit(match, 1, "raider", { x: 5, y: 10 });
    const rifleman = addTestUnit(match, 0, "rifleman", { x: 8, y: 10 });
    issueCommand(match, 1, { type: "attack", unitIds: [raider], targetId: rifleman });
    run(match, 1);
    expect(find(match, raider)!.hp).toBe(UNIT_STATS.raider.maxHp - UNIT_STATS.rifleman.damage);
  });

  it("fire at the nearest enemy in range, the lowest id on a tie, and never chase", () => {
    const match = createMatch(openMap(20, 20), 1);
    const far = addTestUnit(match, 1, "harvester", { x: 13, y: 10 });
    const right = addTestUnit(match, 1, "harvester", { x: 12, y: 10 });
    const left = addTestUnit(match, 1, "harvester", { x: 8, y: 10 });
    addTestUnit(match, 0, "rifleman", { x: 10, y: 10 });
    run(match, 1);
    const full = UNIT_STATS.harvester.maxHp;
    expect(find(match, right)!.hp).toBe(full - UNIT_STATS.rifleman.damage);
    expect(find(match, left)!.hp).toBe(full);
    expect(find(match, far)!.hp).toBe(full);
  });

  it("ignore enemies out of range", () => {
    const match = createMatch(openMap(20, 20), 1);
    const enemy = addTestUnit(match, 1, "harvester", { x: 14, y: 10 });
    addTestUnit(match, 0, "rifleman", { x: 10, y: 10 });
    run(match, 60);
    expect(find(match, enemy)!.hp).toBe(UNIT_STATS.harvester.maxHp);
  });

  it("that kill each other in the same Tick both die, whatever their ids", () => {
    const match = createMatch(openMap(20, 20), 1);
    const a = addTestUnit(match, 0, "rifleman", { x: 8, y: 10 });
    const b = addTestUnit(match, 1, "rifleman", { x: 10, y: 10 });
    // 50 health, 6 damage: the ninth shot kills, 8 reloads after the first.
    run(match, 8 * UNIT_STATS.rifleman.reloadTicks);
    expect(find(match, a)).toBeDefined();
    expect(find(match, b)).toBeDefined();
    run(match, 1);
    expect(find(match, a)).toBeUndefined();
    expect(find(match, b)).toBeUndefined();
  });
});

describe("Units on a move Command", () => {
  it("hold fire while walking past enemies and open fire on arrival", () => {
    const match = createMatch(openMap(20, 20), 1);
    const rifleman = addTestUnit(match, 0, "rifleman", { x: 2, y: 10 });
    const enemy = addTestUnit(match, 1, "harvester", { x: 6, y: 11 });
    issueCommand(match, 0, { type: "move", unitIds: [rifleman], target: { x: 9, y: 10 } });
    let arrivedAt = -1;
    for (let t = 0; t < 10 * TICKS_PER_SECOND && arrivedAt < 0; t++) {
      advanceTick(match);
      const r = find(match, rifleman)!;
      if (r.x === 9.5 && r.y === 10.5) arrivedAt = t;
      else expect(find(match, enemy)!.hp).toBe(UNIT_STATS.harvester.maxHp);
    }
    expect(arrivedAt).toBeGreaterThan(0);
    expect(find(match, enemy)!.hp).toBeLessThan(UNIT_STATS.harvester.maxHp);
  });
});

describe("Rifleman and Raider", () => {
  it("differ: the Raider is faster and tougher, the Rifleman cheaper", () => {
    const rf = UNIT_STATS.rifleman;
    const rd = UNIT_STATS.raider;
    expect(rd.speed).toBeGreaterThan(rf.speed * 2);
    expect(rd.maxHp).toBeGreaterThan(rf.maxHp * 2);
    expect(rf.cost).toBeLessThan(rd.cost);
  });
});

describe("attacking a Building", () => {
  // openMap(20, 20): Player 1's Refinery covers (13..15, 18..19) and has 900 health.
  const refineryOf = (match: Match, player: 0 | 1) =>
    getPlayerView(match, 0).buildings.find((b) => b.owner === player && b.kind === "refinery");

  it("lands a shot from the Building's right-hand side inside its footprint, not in the Cell beside it", () => {
    // Between the Refinery and the HQ (17..19, 17..19) on the Map's right edge.
    const match = createMatch(openMap(20, 20), 1);
    const raider = addTestUnit(match, 0, "raider", { x: 16, y: 18 });
    const refinery = refineryOf(match, 1)!;
    issueCommand(match, 0, { type: "attack", unitIds: [raider], targetId: refinery.id });
    run(match, 1);
    const [shot] = getPlayerView(match, 0).shots;
    expect(Math.floor(shot!.toX)).toBe(15);
    expect(Math.floor(shot!.toY)).toBe(18);
    expect(shot!.toX).toBeCloseTo(16, 3);
  });

  it("fires at the nearest edge of the footprint until the Building is destroyed and its Cells are free", () => {
    const match = createMatch(openMap(20, 20), 1);
    const raider = addTestUnit(match, 0, "raider", { x: 10, y: 18 });
    const refinery = refineryOf(match, 1)!;
    expect(issueCommand(match, 0, { type: "attack", unitIds: [raider], targetId: refinery.id })).toEqual({ ok: true });
    run(match, 1);
    expect(refineryOf(match, 1)!.hp).toBe(890);
    expect(getPlayerView(match, 0).shots).toEqual([{ fromX: 10.5, fromY: 18.5, toX: 13, toY: 18.5, tick: 0 }]);
    // 90 shots of 10, one every 12 Ticks, the first at once.
    run(match, 89 * UNIT_STATS.raider.reloadTicks - 1);
    expect(refineryOf(match, 1)!.hp).toBe(10);
    run(match, 1);
    expect(refineryOf(match, 1)).toBeUndefined();
    expect(issueCommand(match, 0, { type: "move", unitIds: [raider], target: { x: 14, y: 18 } })).toEqual({ ok: true });
    run(match, 2 * TICKS_PER_SECOND);
    expect(find(match, raider)).toMatchObject({ x: 14.5, y: 18.5 });
  });

  it("walks up to a Building out of range, then stands and fires", () => {
    const match = createMatch(openMap(20, 20), 1);
    // From (7, 18) the Raider sees the Refinery's nearest Cells but is 5.5 Cells from its edge.
    const raider = addTestUnit(match, 0, "raider", { x: 7, y: 18 });
    issueCommand(match, 0, { type: "attack", unitIds: [raider], targetId: refineryOf(match, 1)!.id });
    run(match, 2 * TICKS_PER_SECOND);
    const r = find(match, raider)!;
    expect(13 - r.x).toBeLessThanOrEqual(UNIT_STATS.raider.range);
    expect(refineryOf(match, 1)!.hp).toBeLessThan(900);
    run(match, 20);
    expect(find(match, raider)!.x).toBe(r.x);
  });

  it("walks to a remembered Building and gives up when it turns out to be gone", () => {
    const match = createMatch(openMap(20, 20), 1);
    const raider = addTestUnit(match, 0, "raider", { x: 7, y: 18 });
    const refinery = refineryOf(match, 1)!;
    issueCommand(match, 0, { type: "move", unitIds: [raider], target: { x: 2, y: 10 } });
    run(match, 3 * TICKS_PER_SECOND);
    removeTestBuilding(match, refinery.id);
    run(match, 1);
    expect(refineryOf(match, 1)).toMatchObject({ id: refinery.id, remembered: true });
    expect(issueCommand(match, 0, { type: "attack", unitIds: [raider], targetId: refinery.id })).toEqual({ ok: true });
    run(match, 4 * TICKS_PER_SECOND);
    expect(refineryOf(match, 1)).toBeUndefined();
    const at = find(match, raider)!;
    run(match, 20);
    expect(find(match, raider)).toMatchObject({ x: at.x, y: at.y });
    expect(at.x).toBeLessThan(13 - UNIT_STATS.raider.range + 2);
  });
});

describe("a Tank sent at a remembered Building from a slant", () => {
  // Range is measured to the nearest point of a footprint and sight to a Cell's centre, so from a slant a
  // Tank, whose sight is only half a Cell more than its range, comes into range of a Cell it does not see yet.
  const WALL = { x: 20, y: 20 };
  const theirWall = (match: Match, viewer: 0 | 1) => getPlayerView(match, viewer).buildings.find((b) => b.owner === 1 && b.kind === "wall");

  /** Player 1's Wall, which Player 0 saw once, and a Tank of Player 0 told to attack it from far off on the diagonal. */
  function staged(wallStands: boolean): Match {
    const match = createMatch(openMap(40, 40), 1);
    addTestBuilding(match, 1, "wall", WALL);
    const sawIt = addTestUnit(match, 0, "harvester", { x: WALL.x - 2, y: WALL.y - 2 });
    run(match, 1);
    setTestUnitHp(match, sawIt, 0);
    const wall = theirWall(match, 0)!;
    if (!wallStands) removeTestBuilding(match, wall.id);
    run(match, 1);
    expect(theirWall(match, 0)).toMatchObject({ remembered: true });
    const tank = addTestUnit(match, 0, "tank", { x: 10, y: 10 });
    expect(issueCommand(match, 0, { type: "attack", unitIds: [tank], targetId: wall.id })).toEqual({ ok: true });
    return match;
  }

  it("walks on until it sees the Building is gone, and does not stand in range of the memory for good", () => {
    const match = staged(false);
    run(match, 20 * TICKS_PER_SECOND);
    expect(theirWall(match, 0)).toBeUndefined();
  });

  it("does not fire at the Building before its Player sees it, and destroys it then", () => {
    const match = staged(true);
    for (let t = 0; t < 40 * TICKS_PER_SECOND && theirWall(match, 1); t++) {
      advanceTick(match);
      const wall = theirWall(match, 1);
      if (wall && wall.hp < wall.maxHp) expect(theirWall(match, 0)).toMatchObject({ remembered: false });
    }
    expect(theirWall(match, 1)).toBeUndefined();
  });
});

describe("idle Units and enemy Buildings", () => {
  const refineryHp = (match: Match) =>
    getPlayerView(match, 0).buildings.find((b) => b.owner === 1 && b.kind === "refinery")!.hp;

  it("fire at an enemy Building in range when no enemy Unit is", () => {
    const match = createMatch(openMap(20, 20), 1);
    addTestUnit(match, 0, "rifleman", { x: 10, y: 18 });
    run(match, 1);
    expect(refineryHp(match)).toBe(900 - UNIT_STATS.rifleman.damage);
  });

  it("fire at an enemy Unit in range before any Building", () => {
    const match = createMatch(openMap(20, 20), 1);
    addTestUnit(match, 0, "rifleman", { x: 10, y: 18 });
    const enemy = addTestUnit(match, 1, "harvester", { x: 10, y: 15 });
    run(match, 1);
    expect(find(match, enemy)!.hp).toBe(UNIT_STATS.harvester.maxHp - UNIT_STATS.rifleman.damage);
    expect(refineryHp(match)).toBe(900);
  });
});

describe("sight and range, over every armed kind in the tuning file", () => {
  // A Unit fires at a Building only once its Player sees it, and one that is in range and does not see it walks
  // on. Units stop on Cell centres, so a kind that could stand on one in range of a footprint and see none of
  // its Cells would stand there with its attack for good and never fire.
  // The two measures are the Simulation's own: range to the nearest point of the footprint (`aimPoint` in
  // combat.ts), sight to a Cell's centre (`reveal` in fog.ts).
  const sizes = [...new Set(Object.values(BUILDING_STATS).map((b) => `${b.width}x${b.height}`))].map((size) => {
    const [width, height] = size.split("x").map(Number);
    return { width: width!, height: height! };
  });
  const armed = (Object.keys(UNIT_STATS) as UnitKind[]).filter((kind) => UNIT_STATS[kind].range > 0);

  it.each(armed)("a %s standing on a Cell's centre in range of a footprint sees one of its Cells", (kind) => {
    const { range, sight } = UNIT_STATS[kind];
    const reach = Math.ceil(range) + 1;
    for (const { width, height } of sizes) {
      for (let cy = -reach; cy < height + reach; cy++) {
        for (let cx = -reach; cx < width + reach; cx++) {
          const onFootprint = cx >= 0 && cx < width && cy >= 0 && cy < height;
          const at = { x: cx + 0.5, y: cy + 0.5 };
          const nearest = { x: Math.min(Math.max(at.x, 0), width), y: Math.min(Math.max(at.y, 0), height) };
          if (onFootprint || Math.hypot(nearest.x - at.x, nearest.y - at.y) > range) continue;
          let seen = false;
          for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) seen ||= Math.hypot(x + 0.5 - at.x, y + 0.5 - at.y) <= sight;
          }
          expect(seen, `${kind} at Cell (${cx}, ${cy}) by a ${width}x${height} footprint`).toBe(true);
        }
      }
    }
  });

  it("covers the Tank and the Rocket Gunner, whose sight is nearest their range", () => {
    expect(armed).toEqual(expect.arrayContaining(["tank", "rocketGunner"]));
  });
});
