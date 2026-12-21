import { describe, expect, it } from "vitest";
import { createMatch, getPlayerView, issueCommand, type Match, type PlayerId } from "./index";
import { openMap } from "./testing/maps";
import { addTestBuilding, addTestUnit, run, setTestCredits, snapshot } from "./testing/setup";
import { BUILDING_STATS, UNIT_STATS } from "./tuning";

// Short of power: a Player that draws more than it supplies builds and trains
// at half speed and its Turrets take twice their reload. openMap puts Player
// 0's HQ at the top left with its Refinery beside it (supply 50, draw 30) and
// Player 1's at the bottom right.

const BARRACKS_TICKS = BUILDING_STATS.barracks.buildTicks;
const RIFLEMAN_TICKS = UNIT_STATS.rifleman.trainTicks;

const view = (match: Match, player: PlayerId = 0) => getPlayerView(match, player);
const riflemen = (match: Match, player: PlayerId) =>
  view(match, player).units.filter((u) => u.owner === player && u.kind === "rifleman").length;

/** A Match in which Player 0 is short of power: a Vehicle Factory takes its draw to 70 against the HQ's 50. */
function shortMatch(): Match {
  const match = createMatch(openMap(40, 40), 1);
  addTestBuilding(match, 0, "vehicleFactory", { x: 8, y: 0 });
  expect(view(match).power).toEqual({ supply: 50, draw: 70, short: true });
  return match;
}

describe("a Player short of power: the HQ's production", () => {
  it("takes twice the Ticks to finish a Building, and nothing is cancelled or refunded", () => {
    const match = shortMatch();
    expect(issueCommand(match, 0, { type: "startBuilding", kind: "barracks" })).toEqual({ ok: true });
    const credits = view(match).credits;
    run(match, BARRACKS_TICKS);
    expect(view(match).production).toEqual({ kind: "barracks", progress: 0.5, ready: false });
    run(match, BARRACKS_TICKS - 1);
    expect(view(match).production).toMatchObject({ kind: "barracks", ready: false });
    run(match, 1);
    expect(view(match).production).toEqual({ kind: "barracks", progress: 1, ready: true });
    expect(view(match).credits).toBe(credits);
  });

  it("runs at full speed again from the Tick power is back", () => {
    const match = shortMatch();
    issueCommand(match, 0, { type: "startBuilding", kind: "barracks" });
    run(match, BARRACKS_TICKS);
    addTestBuilding(match, 0, "powerPlant", { x: 0, y: 6 });
    expect(view(match).power.short).toBe(false);
    // Half is done, so half the full-speed Ticks are left.
    run(match, BARRACKS_TICKS / 2 - 1);
    expect(view(match).production).toMatchObject({ ready: false });
    run(match, 1);
    expect(view(match).production).toMatchObject({ ready: true });
  });

  it("leaves the other Player, who has enough, at full speed", () => {
    const match = shortMatch();
    issueCommand(match, 1, { type: "startBuilding", kind: "barracks" });
    run(match, BARRACKS_TICKS);
    expect(view(match, 1).production).toEqual({ kind: "barracks", progress: 1, ready: true });
  });
});

describe("a Player short of power: training", () => {
  /** Both Players get a Barracks and queue a Rifleman; Player 0's Turret takes its draw past its supply. */
  function bothTrain(): Match {
    const match = createMatch(openMap(40, 40), 1);
    addTestBuilding(match, 0, "barracks", { x: 0, y: 6 });
    addTestBuilding(match, 0, "turret", { x: 4, y: 6 });
    addTestBuilding(match, 1, "barracks", { x: 30, y: 30 });
    expect(view(match, 0).power.short).toBe(true);
    expect(view(match, 1).power.short).toBe(false);
    for (const player of [0, 1] as const) {
      const barracks = view(match, player).buildings.find((b) => b.owner === player && b.kind === "barracks")!;
      expect(issueCommand(match, player, { type: "train", buildingId: barracks.id, kind: "rifleman" })).toEqual({ ok: true });
    }
    return match;
  }

  it("takes twice the Ticks to train a Unit, while the other Player's comes out on time", () => {
    const match = bothTrain();
    const credits = view(match).credits;
    run(match, RIFLEMAN_TICKS);
    // Each Player starts with two Riflemen.
    expect(riflemen(match, 1)).toBe(3);
    expect(riflemen(match, 0)).toBe(2);
    const barracks = view(match).buildings.find((b) => b.owner === 0 && b.kind === "barracks")!;
    expect(barracks.training).toMatchObject({ queue: ["rifleman"], progress: 0.5 });
    run(match, RIFLEMAN_TICKS - 1);
    expect(riflemen(match, 0)).toBe(2);
    run(match, 1);
    expect(riflemen(match, 0)).toBe(3);
    expect(view(match).credits).toBe(credits);
  });

  it("runs at full speed again from the Tick power is back", () => {
    const match = bothTrain();
    run(match, RIFLEMAN_TICKS);
    addTestBuilding(match, 0, "powerPlant", { x: 0, y: 10 });
    run(match, RIFLEMAN_TICKS / 2 - 1);
    expect(riflemen(match, 0)).toBe(2);
    run(match, 1);
    expect(riflemen(match, 0)).toBe(3);
  });
});

describe("a Player short of power: Turrets and Units", () => {
  const RELOAD = BUILDING_STATS.turret.reloadTicks;
  const TURRET = { x: 20, y: 20 };

  /**
   * Player 0's Turret in the middle of the Map with one of Player 1's Tanks in
   * its range, told to stop so it stays there. Returns how many shots the
   * Turret fires over `ticks`, counted from Player 0's view.
   */
  function turretShots(match: Match, ticks: number): number {
    let shots = 0;
    for (let t = 0; t < ticks; t++) {
      run(match, 1);
      shots += view(match).shots.filter((s) => s.fromX === TURRET.x + 0.5 && s.fromY === TURRET.y + 0.5).length;
    }
    return shots;
  }

  function turretAndTank(): Match {
    const match = createMatch(openMap(40, 40), 1);
    addTestBuilding(match, 0, "turret", TURRET);
    addTestUnit(match, 1, "tank", { x: 24, y: 20 });
    // The HQ's 50 against the Refinery's 30 and the Turret's 20: level, so not short.
    expect(view(match).power).toEqual({ supply: 50, draw: 50, short: false });
    return match;
  }

  it("a Turret fires once a reload with enough power", () => {
    expect(turretShots(turretAndTank(), 8 * RELOAD)).toBe(8);
  });

  it("a short Player's Turret fires half as often", () => {
    const match = turretAndTank();
    addTestBuilding(match, 0, "barracks", { x: 0, y: 6 });
    expect(view(match).power.short).toBe(true);
    expect(turretShots(match, 8 * RELOAD)).toBe(4);
  });

  it("a Turret is back to its reload once power is back", () => {
    const match = turretAndTank();
    addTestBuilding(match, 0, "barracks", { x: 0, y: 6 });
    expect(turretShots(match, 4 * RELOAD)).toBe(2);
    addTestBuilding(match, 0, "powerPlant", { x: 0, y: 10 });
    expect(turretShots(match, 4 * RELOAD)).toBe(4);
  });

  it("a short Player's Units fire as often as ever", () => {
    const shotsAt = (short: boolean): number => {
      const match = createMatch(openMap(40, 40), 1);
      if (short) addTestBuilding(match, 0, "vehicleFactory", { x: 8, y: 0 });
      expect(view(match).power.short).toBe(short);
      const raider = addTestUnit(match, 0, "raider", { x: 20, y: 20 });
      const target = addTestUnit(match, 1, "tank", { x: 23, y: 20 });
      issueCommand(match, 0, { type: "attack", unitIds: [raider], targetId: target });
      let shots = 0;
      for (let t = 0; t < 4 * UNIT_STATS.raider.reloadTicks!; t++) {
        run(match, 1);
        shots += view(match).shots.filter((s) => s.fromX === 20.5 && s.fromY === 20.5).length;
      }
      return shots;
    };
    expect(shotsAt(true)).toBe(4);
    expect(shotsAt(false)).toBe(4);
  });
});

describe("short of power and replays", () => {
  it("gives the same Match from the same seed and Commands", () => {
    const play = (): string => {
      const match = shortMatch();
      addTestBuilding(match, 0, "barracks", { x: 0, y: 6 });
      addTestBuilding(match, 0, "turret", { x: 20, y: 20 });
      addTestUnit(match, 1, "tank", { x: 24, y: 20 });
      setTestCredits(match, 0, 5000);
      const barracks = view(match).buildings.find((b) => b.owner === 0 && b.kind === "barracks")!;
      issueCommand(match, 0, { type: "startBuilding", kind: "powerPlant" });
      issueCommand(match, 0, { type: "train", buildingId: barracks.id, kind: "rifleman" });
      run(match, 2 * BUILDING_STATS.powerPlant.buildTicks);
      issueCommand(match, 0, { type: "placeBuilding", at: { x: 0, y: 10 } });
      run(match, 100);
      return snapshot(match);
    };
    expect(play()).toBe(play());
  });
});
