import { describe, expect, it } from "vitest";
import {
  advanceTick,
  BUILDING_STATS,
  type CellPos,
  type Command,
  createMatch,
  type EntityId,
  getPlayerView,
  issueCommand,
  type Match,
  OPPONENT,
  type PlayerView,
  TICKS_PER_SECOND,
  UNIT_STATS,
} from "../sim";
import { testMap } from "../sim/testing/maps";
import { addTestBuilding, addTestUnit, setTestCredits, setTestOre, setTestUnitHp } from "../sim/testing/setup";
import { buildCommands, createPlacementMemory, type PlacementMemory, trainCommands, TUNED_ARSENAL, type WaveNeeds } from "./economy";
import { chooseOre, type DangerMemory, harvestCommands, type PassedOver, rememberDanger } from "./harvesting";
import { createOpponent, THINK_EVERY_TICKS } from "./opponent";

// 40x40: Player 0's Refinery covers (4..6, 0..1). A near Ore Field at (8..9, 8)
// and a far one at (20..21, 4), each watched by a Player 0 Rifleman so both are known.
const rows = Array.from({ length: 40 }, (_, y) =>
  Array.from({ length: 40 }, (_, x) =>
    (y === 8 && (x === 8 || x === 9)) || (y === 4 && (x === 20 || x === 21)) ? "*" : ".",
  ).join(""),
);
const refinery = { x: 5.5, y: 1 };
/** What the Opponent tells its economy until its first wave has set off. */
const BEFORE_FIRST_WAVE: WaveNeeds = { firstWaveSent: false, nextWaveCovered: false };

function scene(withEnemyAtNearField: boolean, withEnemyAtFarField = false): PlayerView {
  const match = createMatch(testMap(rows), 1);
  addTestUnit(match, 0, "rifleman", { x: 9, y: 10 });
  addTestUnit(match, 0, "rifleman", { x: 20, y: 6 });
  if (withEnemyAtNearField) addTestUnit(match, 1, "rifleman", { x: 10, y: 11 });
  // In sight of the Rifleman watching the far field, and within the danger radius of its Ore.
  if (withEnemyAtFarField) addTestUnit(match, 1, "rifleman", { x: 24, y: 6 });
  return getPlayerView(match, 0);
}

describe("choosing Ore for the Opponent's Harvesters", () => {
  it("takes the known Ore nearest the Refinery", () => {
    const view = scene(false);
    expect(chooseOre(view, new Map(), refinery)).toEqual({ x: 8, y: 8 });
  });

  it("passes over a field where an enemy fighter was seen lately for a safer one", () => {
    const view = scene(true);
    const danger: DangerMemory = new Map();
    rememberDanger(danger, view);
    expect(chooseOre(view, danger, refinery)).toEqual({ x: 20, y: 4 });
  });

  it("goes back to the near field once the sighting is old", () => {
    const view = scene(true);
    const danger: DangerMemory = new Map();
    rememberDanger(danger, view);
    const later = { ...view, tick: view.tick + OPPONENT.dangerTicks + 1, units: [] };
    rememberDanger(danger, later);
    expect(chooseOre(later, danger, refinery)).toEqual({ x: 8, y: 8 });
  });

  it("still takes the nearest field when no known field is safe", () => {
    const view = scene(true, true);
    const danger: DangerMemory = new Map();
    rememberDanger(danger, view);
    expect(danger.size).toBe(2);
    expect(chooseOre(view, danger, refinery)).toEqual({ x: 8, y: 8 });
  });
});

describe("a Harvester kept off the near field by an enemy fighter", () => {
  const NEAR: CellPos = { x: 8, y: 8 };
  const FAR: CellPos = { x: 20, y: 4 };

  /**
   * Player 0's Harvesters led as the Opponent leads them, on a real Match: at
   * each think the sightings are noted from its own view and the harvest
   * Commands given are issued. Returns where the Harvester was sent, think by think.
   */
  function lead(match: Match) {
    const danger: DangerMemory = new Map();
    const fields = new Map<EntityId, CellPos>();
    const passedOver: PassedOver = new Map();
    return (thinks: number): CellPos[] => {
      const sent: CellPos[] = [];
      for (let n = 0; n < thinks; n++) {
        const view = getPlayerView(match, 0);
        rememberDanger(danger, view);
        const commands: Command[] = harvestCommands(view, danger, fields, () => 0, passedOver);
        for (const command of commands) {
          expect(issueCommand(match, 0, command), JSON.stringify(command)).toEqual({ ok: true });
          if (command.type === "harvest") sent.push(command.target);
        }
        for (let t = 0; t < THINK_EVERY_TICKS; t++) advanceTick(match);
      }
      return sent;
    };
  }

  /** Both fields known to Player 0, a Rifleman of its own by the near one, and one of Player 1's Riflemen at `enemyAt`. */
  function staged(enemyAt: CellPos): { match: Match; enemy: EntityId } {
    const match = createMatch(testMap(rows), 1);
    addTestUnit(match, 0, "rifleman", { x: 9, y: 10 });
    addTestUnit(match, 0, "rifleman", { x: 20, y: 6 });
    return { match, enemy: addTestUnit(match, 1, "rifleman", enemyAt) };
  }

  it("goes back to the near field once the fighter has not been seen for a while, and not before", () => {
    // Four Cells below Player 0's Rifleman: in its sight, out of either's range, so nobody fires.
    const { match, enemy } = staged({ x: 9, y: 14 });
    // More Ore in the far field than a Harvester digs in the time: it is not for want of Ore that it comes back.
    setTestOre(match, FAR, 50_000);
    const think = lead(match);
    expect(think(1)).toEqual([FAR]);
    // It walks off south into the Fog of War: gone from the view, but nobody saw it fall.
    expect(issueCommand(match, 1, { type: "move", unitIds: [enemy], target: { x: 9, y: 36 } })).toEqual({ ok: true });
    const whileRemembered = Math.floor(OPPONENT.dangerTicks / THINK_EVERY_TICKS) - 5;
    expect(think(whileRemembered)).toEqual([]);
    expect(getPlayerView(match, 0).units.some((u) => u.id === enemy)).toBe(false);
    // The sighting is old soon after; a full Harvester unloads first, so allow it the way home.
    expect(think(120)).toEqual([NEAR]);
    expect(getPlayerView(match, 0).map.ore[FAR.y * 40 + FAR.x]).toBeGreaterThan(0);
  });

  it("looks at enough ground round a last sighting: no Unit gets farther than that between two thinks", () => {
    const fastest = Math.max(...Object.values(UNIT_STATS).map((stats) => stats.speed));
    expect((fastest * THINK_EVERY_TICKS) / TICKS_PER_SECOND).toBeLessThanOrEqual(OPPONENT.goneRadius);
  });

  it("goes back at once when the fighter is seen to fall, as a scout shot at the rally point is", () => {
    // Beside Player 0's Rifleman and at its last health: it falls to the first shot.
    const { match, enemy } = staged({ x: 10, y: 11 });
    setTestUnitHp(match, enemy, 1);
    const think = lead(match);
    expect(think(1)).toEqual([FAR]);
    expect(getPlayerView(match, 1).units.some((u) => u.id === enemy)).toBe(false);
    expect(think(1)).toEqual([NEAR]);
  });
});

describe("the Opponent short of Harvesters", () => {
  // Player 0 with two Refineries wants four Harvesters and has one; its build
  // order is up to the Turret.
  function shortOfHarvesters(credits: number): PlayerView {
    const match = createMatch(testMap(rows), 1);
    addTestBuilding(match, 0, "barracks", { x: 0, y: 6 });
    addTestBuilding(match, 0, "refinery", { x: 8, y: 0 });
    addTestBuilding(match, 0, "vehicleFactory", { x: 3, y: 6 });
    // In power, with room for the Turret: what it holds back is then for the Harvester alone.
    addTestBuilding(match, 0, "powerPlant", { x: 0, y: 10 });
    setTestCredits(match, 0, credits);
    return getPlayerView(match, 0);
  }

  it("keeps a Harvester's worth back from army and Turrets", () => {
    const view = shortOfHarvesters(1000);
    expect(buildCommands(view, createPlacementMemory(), BEFORE_FIRST_WAVE)).toEqual([]);
    expect(trainCommands(view, BEFORE_FIRST_WAVE, TUNED_ARSENAL, 0).map((c) => c.type === "train" && c.kind)).toEqual(["harvester"]);
  });

  it("trains no army while it can't yet afford the Harvester", () => {
    expect(trainCommands(shortOfHarvesters(600), BEFORE_FIRST_WAVE, TUNED_ARSENAL, 0)).toEqual([]);
  });

  it("does not train the Harvester with the Credits its HQ spends on a Refinery in the same think: no Command is rejected", () => {
    // One Refinery, so the second is next in its build order, and one Harvester of the two it wants.
    const match = createMatch(testMap(rows), 1);
    addTestBuilding(match, 0, "barracks", { x: 0, y: 6 });
    addTestBuilding(match, 0, "vehicleFactory", { x: 3, y: 6 });
    addTestBuilding(match, 0, "powerPlant", { x: 0, y: 10 });
    // Enough for the Refinery or for the Harvester, and not for both.
    setTestCredits(match, 0, BUILDING_STATS.refinery.cost + UNIT_STATS.harvester.cost - 100);
    const commands = createOpponent(0, 1).think(getPlayerView(match, 0));
    expect(commands).toContainEqual({ type: "startBuilding", kind: "refinery" });
    for (const command of commands) expect(issueCommand(match, 0, command), JSON.stringify(command)).toEqual({ ok: true });
  });
});

describe("the Opponent's HQ with nowhere to place a finished Building", () => {
  // Dry land only round each starting base, so no Vehicle Factory fits anywhere.
  const cramped = Array.from({ length: 30 }, (_, y) => {
    if (y < 6) return ".".repeat(8) + "~".repeat(22);
    if (y >= 24) return "~".repeat(20) + ".".repeat(10);
    return "~".repeat(30);
  });
  const readyVehicleFactory = (): PlayerView => ({
    ...getPlayerView(createMatch(testMap(cramped), 1), 0),
    production: { kind: "vehicleFactory", progress: 1, ready: true },
  });
  /** Thinks until the HQ cancels, returning how many it took. */
  const thinksUntilCancel = (view: PlayerView, memory: PlacementMemory): number => {
    for (let n = 1; n <= 100; n++) {
      if (buildCommands(view, memory, BEFORE_FIRST_WAVE).some((c) => c.type === "cancelBuilding")) return n;
    }
    return Infinity;
  };

  it("gives every finished Building the full number of tries, even after an earlier one was cancelled", () => {
    const memory = createPlacementMemory();
    const first = thinksUntilCancel(readyVehicleFactory(), memory);
    expect(first).toBeGreaterThan(1);
    expect(first).toBeLessThan(Infinity);
    // The next Building gets as long as the first did, so start and cancel can't follow each other every think.
    expect(thinksUntilCancel(readyVehicleFactory(), memory)).toBe(first);
  });
});
