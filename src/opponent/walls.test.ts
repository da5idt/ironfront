import { describe, expect, it } from "vitest";
import { type BuildingView, type CellPos, getPlayerView, type MapDef, type Match, OPPONENT, type UnitView } from "../sim";
import { testMap } from "../sim/testing/maps";
import { addTestBuilding, addTestUnit, setTestCredits, setTestUnitHp } from "../sim/testing/setup";
import { createOpponent } from "./opponent";
import { base, BUILD_ORDER_DONE, type Given, play, SECONDS } from "./testing/stage";

// The Opponent's wave and the other Player's Walls, through the Opponent's
// seam: its Player view in, Commands out, in a staged Match. It plays Player 0
// on a Map of 40 by 40 Cells: HQ on (0..2, 0..2), rally point at about (6, 6).
// Player 1's starting base is in the far corner, which the Opponent never sees.

const RALLY = { x: 6, y: 6 };
const SITES = [
  { x: 10, y: 0 },
  { x: 14, y: 0 },
  { x: 18, y: 0 },
  { x: 22, y: 0 },
];
/** The other Player's Barracks, on (26..27, 14..15). */
const OUTPOST = { x: 26, y: 14 };
/**
 * The ring of Walls round the Barracks, with six clear Cells between them on
 * every side: more than any Unit's range or sight, so from outside the ring
 * the Barracks is neither shot at nor seen.
 */
const RING = { left: 19, right: 34, top: 7, bottom: 22 };
/** A Cell inside the ring, in sight of the Barracks and of the ring's bottom row, and out of a Rifleman's range of both. */
const LOOKOUT = { x: 26, y: 20 };
/** A Wall of the ring's far side, seen from the Opponent's base. */
const FAR_SIDE = { x: RING.right, y: 14 };

const onRing = (x: number, y: number): boolean =>
  x >= RING.left && x <= RING.right && y >= RING.top && y <= RING.bottom &&
  (x === RING.left || x === RING.right || y === RING.top || y === RING.bottom);
const insideRing = (p: { x: number; y: number }): boolean =>
  p.x > RING.left + 1 && p.x < RING.right && p.y > RING.top + 1 && p.y < RING.bottom;

/** Rock from here along a row and a column to the Map's edges shuts Player 1's corner off, its base well out of sight behind it. */
const SHUT_OFF_FROM = 28;

/** Open ground, with the lookout's Cell shut in by rock on every side: a Unit on it sees out but goes nowhere. */
function mapWithLookout(cornerShutOff = false): MapDef {
  const rock = (x: number, y: number): boolean =>
    (Math.abs(x - LOOKOUT.x) <= 1 && Math.abs(y - LOOKOUT.y) <= 1 && !(x === LOOKOUT.x && y === LOOKOUT.y)) ||
    (cornerShutOff && Math.min(x, y) === SHUT_OFF_FROM && Math.max(x, y) >= SHUT_OFF_FROM);
  return testMap(Array.from({ length: 40 }, (_, y) => Array.from({ length: 40 }, (_, x) => (rock(x, y) ? "#" : ".")).join("")));
}

const theirs = (match: Match): BuildingView[] => getPlayerView(match, 1).buildings.filter((b) => b.owner === 1);
const theirWalls = (match: Match): BuildingView[] => theirs(match).filter((b) => b.kind === "wall");
const knownWalls = (match: Match): BuildingView[] =>
  getPlayerView(match, 0).buildings.filter((b) => b.owner === 1 && b.kind === "wall");
const outpost = (match: Match): BuildingView | undefined => theirs(match).find((b) => b.kind === "barracks");
const army = (match: Match): UnitView[] => getPlayerView(match, 0).units.filter((u) => u.owner === 0 && u.kind === "rifleman");

/** Player 1's Walls on every Cell of the ring but `gaps`. */
function ringOfWalls(match: Match, gaps: readonly CellPos[] = []): void {
  for (let y = RING.top; y <= RING.bottom; y++) {
    for (let x = RING.left; x <= RING.right; x++) {
      if (onRing(x, y) && !gaps.some((g) => g.x === x && g.y === y)) addTestBuilding(match, 1, "wall", { x, y });
    }
  }
}

/**
 * Player 0's base with more Riflemen at home than a first wave takes, and
 * nothing to spend: the Opponent trains and builds nothing, so all it does is
 * lead the Units it has.
 */
function baseWithAnArmy(map: MapDef = mapWithLookout()): Match {
  const match = base(BUILD_ORDER_DONE, SITES, map);
  for (let i = 0; i < 7; i++) addTestUnit(match, 0, "rifleman", { x: RALLY.x - 3 + i, y: RALLY.y + 1 });
  setTestCredits(match, 0, 0);
  setTestUnitHp(match, getPlayerView(match, 0).units.find((u) => u.owner === 0 && u.kind === "harvester")!.id, 0);
  return match;
}

/**
 * Shows Player 0 the open ground where the ring will stand, before any Wall is
 * there: Riflemen of its own every 4 Cells over the ring's area, gone again
 * after a look, so every Cell of it is remembered as empty.
 */
function exploreRingArea(match: Match): void {
  const scouts: number[] = [];
  for (let y = RING.top; y <= RING.bottom; y += 4) {
    for (let x = RING.left; x <= RING.right; x += 4) {
      if (Math.abs(x - LOOKOUT.x) > 1 || Math.abs(y - LOOKOUT.y) > 1) scouts.push(addTestUnit(match, 0, "rifleman", { x, y }));
    }
  }
  play(match, createOpponent(0, 2), 2);
  for (const id of scouts) setTestUnitHp(match, id, 0);
  play(match, createOpponent(0, 2), 2);
  const { visibility, width } = getPlayerView(match, 0).map;
  for (let y = RING.top; y <= RING.bottom; y++) {
    for (let x = RING.left; x <= RING.right; x++) expect(visibility[y * width + x], `${x},${y}`).not.toBe("unexplored");
  }
}

/** The attack Commands given on a Wall, each with the Wall's id. */
function attacksOnWalls(given: readonly Given[], wallIds: ReadonlySet<number>): Given[] {
  return given.filter((g) => g.command.type === "attack" && wallIds.has(g.command.targetId));
}

const ids = (buildings: readonly BuildingView[]): Set<number> => new Set(buildings.map((b) => b.id));
const FIRST_WAVE_AND_A_FIGHT = OPPONENT.firstWaveTick + 300 * SECONDS;

describe("Computer Opponent's wave against a base behind Walls", () => {
  it("destroys a Wall of a closed ring and then the Barracks inside", () => {
    const match = baseWithAnArmy();
    addTestBuilding(match, 1, "barracks", OUTPOST);
    ringOfWalls(match);
    addTestUnit(match, 0, "rifleman", LOOKOUT);
    const walls = ids(theirWalls(match));
    const lookout = army(match).find((u) => u.x === LOOKOUT.x + 0.5 && u.y === LOOKOUT.y + 0.5)!;
    let wentIn = false;

    const given = play(match, createOpponent(0, 1), FIRST_WAVE_AND_A_FIGHT, {
      done: () => {
        wentIn ||= army(match).some((u) => u.id !== lookout.id && insideRing(u));
        return outpost(match) === undefined;
      },
    });

    expect(outpost(match)).toBeUndefined();
    expect(wentIn).toBe(true);
    expect(theirWalls(match).length).toBeLessThan(walls.size);
    expect(attacksOnWalls(given, walls).length).toBeGreaterThan(0);
    // It breaks through where it stands, and does not take the ring down.
    expect(walls.size - theirWalls(match).length).toBeLessThanOrEqual(2);
  });

  it("goes in by a gap in the ring and attacks no Wall", () => {
    const match = baseWithAnArmy();
    addTestBuilding(match, 1, "barracks", OUTPOST);
    // On the side away from the Opponent's base, so the wave comes to the Walls first and has to go round.
    ringOfWalls(match, [FAR_SIDE]);
    addTestUnit(match, 0, "rifleman", LOOKOUT);
    const walls = ids(theirWalls(match));

    const given = play(match, createOpponent(0, 1), FIRST_WAVE_AND_A_FIGHT, { done: () => outpost(match) === undefined });

    expect(outpost(match)).toBeUndefined();
    expect(attacksOnWalls(given, walls)).toEqual([]);
    expect(theirWalls(match)).toHaveLength(walls.size);
  });

  it("sets off for a Barracks it remembers as if no Wall stood round it, and turns on a Wall only once it has seen it", () => {
    const match = baseWithAnArmy();
    addTestBuilding(match, 1, "barracks", OUTPOST);
    // Someone saw the Barracks once and is gone; the ring went up afterwards, out of sight.
    const sawIt = addTestUnit(match, 0, "rifleman", { x: OUTPOST.x - 4, y: OUTPOST.y });
    setTestUnitHp(match, sawIt, 0);
    play(match, createOpponent(0, 2), 2);
    ringOfWalls(match);
    const walls = ids(theirWalls(match));
    expect(getPlayerView(match, 0).buildings.find((b) => b.owner === 1)).toMatchObject({ kind: "barracks", remembered: true });
    expect(knownWalls(match)).toEqual([]);

    const opponent = createOpponent(0, 1);
    let firstWallSeen: number | null = null;
    /** How far the wave's nearest Unit was from the ring, in Cells, when the Opponent first saw a Wall. */
    let fromRingThen = Infinity;
    const given = play(match, opponent, FIRST_WAVE_AND_A_FIGHT, {
      done: () => {
        if (firstWallSeen === null && knownWalls(match).length > 0) {
          firstWallSeen = getPlayerView(match, 0).tick;
          fromRingThen = Math.min(...army(match).map((u) => RING.left - u.x));
        }
        return outpost(match) === undefined;
      },
    });

    // The wave was sent at the Barracks and walked up to the ring before anything was known of it.
    expect(firstWallSeen).not.toBeNull();
    expect(fromRingThen).toBeLessThan(8);
    const onWalls = attacksOnWalls(given, walls);
    expect(onWalls.length).toBeGreaterThan(0);
    for (const g of onWalls) expect(g.tick).toBeGreaterThanOrEqual(firstWallSeen!);
    expect(outpost(match)).toBeUndefined();
  });

  it("destroys a Wall of a closed ring that went up over ground it had seen open", () => {
    const match = baseWithAnArmy();
    addTestBuilding(match, 1, "barracks", OUTPOST);
    exploreRingArea(match);
    ringOfWalls(match);
    addTestUnit(match, 0, "rifleman", LOOKOUT);
    const walls = ids(theirWalls(match));
    // The Walls out of the lookout's sight stand on Cells it remembers as empty.
    expect(knownWalls(match).length).toBeLessThan(walls.size / 2);

    const given = play(match, createOpponent(0, 1), FIRST_WAVE_AND_A_FIGHT, { done: () => outpost(match) === undefined });

    expect(attacksOnWalls(given, walls).length).toBeGreaterThan(0);
    expect(theirWalls(match).length).toBeLessThan(walls.size);
    expect(outpost(match)).toBeUndefined();
  });

  it("gets in, by the gap or through a Wall, when a ring with one gap went up over ground it had seen open", () => {
    const match = baseWithAnArmy();
    addTestBuilding(match, 1, "barracks", OUTPOST);
    exploreRingArea(match);
    ringOfWalls(match, [FAR_SIDE]);
    addTestUnit(match, 0, "rifleman", LOOKOUT);
    const walls = ids(theirWalls(match));

    play(match, createOpponent(0, 1), FIRST_WAVE_AND_A_FIGHT, { done: () => outpost(match) === undefined });

    expect(outpost(match)).toBeUndefined();
    // By the gap, or through one Wall where it stood: it does not take the ring down.
    expect(walls.size - theirWalls(match).length).toBeLessThanOrEqual(2);
  });

  it("sends no wave while a Wall is all it knows of the other Player", () => {
    // Its scout looks for the other base all the while, and never finds it: no way leads into that corner.
    const match = baseWithAnArmy(mapWithLookout(true));
    addTestBuilding(match, 1, "wall", { x: LOOKOUT.x, y: LOOKOUT.y + 2 });
    addTestUnit(match, 0, "rifleman", LOOKOUT);
    expect(knownWalls(match)).toHaveLength(1);

    const given = play(match, createOpponent(0, 1), OPPONENT.firstWaveTick + 60 * SECONDS);

    expect(given.filter((g) => g.command.type === "attackMove" || g.command.type === "attack")).toEqual([]);
    expect(theirWalls(match)).toHaveLength(1);
    expect(getPlayerView(match, 0).buildings.filter((b) => b.owner === 1)).toHaveLength(1);
  });
});
