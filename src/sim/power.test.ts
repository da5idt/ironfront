import { describe, expect, it } from "vitest";
import {
  type BuildingKind,
  createMatch,
  getMatchStatus,
  getPlayerView,
  HQ_BUILDS,
  issueCommand,
  type Match,
  type PlayerId,
  powerDraw,
  powerSupply,
  TRAINS,
} from "./index";
import { openMap } from "./testing/maps";
import { addTestBuilding, addTestUnit, removeTestBuilding, run, setTestBuildingHp } from "./testing/setup";
import { BUILDING_STATS, ECONOMY, isArmed, TICKS_PER_SECOND } from "./tuning";

const PLANT = BUILDING_STATS.powerPlant;

const own = (match: Match, owner: PlayerId, kind: string) =>
  getPlayerView(match, owner).buildings.filter((b) => b.owner === owner && b.kind === kind);

const power = (match: Match, player: PlayerId = 0) => getPlayerView(match, player).power;

describe("the Power Plant", () => {
  it("costs 600 Credits, covers 2 by 2 Cells, has 500 health and takes 12 seconds", () => {
    expect(PLANT).toMatchObject({ name: "Power Plant", cost: 600, width: 2, height: 2, maxHp: 500 });
    expect(PLANT.buildTicks).toBe(12 * TICKS_PER_SECOND);
    expect(isArmed(PLANT)).toBe(false);
  });

  it("is the sixth thing the HQ builds, after the five it built before", () => {
    expect(HQ_BUILDS.slice(0, 6)).toEqual(["refinery", "barracks", "vehicleFactory", "turret", "hospital", "powerPlant"]);
  });

  it("is built and placed by either Player like any Building", () => {
    // openMap(30, 30): Player 0's HQ is at the top left, Player 1's at the bottom right.
    for (const [player, at] of [[0, { x: 0, y: 6 }], [1, { x: 28, y: 22 }]] as const) {
      const match = createMatch(openMap(30, 30), 1);
      expect(issueCommand(match, player, { type: "startBuilding", kind: "powerPlant" })).toEqual({ ok: true });
      expect(getPlayerView(match, player).credits).toBe(ECONOMY.startingCredits - 600);
      run(match, PLANT.buildTicks - 1);
      expect(getPlayerView(match, player).production).toMatchObject({ kind: "powerPlant", ready: false });
      run(match, 1);
      expect(getPlayerView(match, player).production).toEqual({ kind: "powerPlant", progress: 1, ready: true });
      expect(issueCommand(match, player, { type: "placeBuilding", at }), `Player ${player}`).toEqual({ ok: true });
      expect(own(match, player, "powerPlant")).toEqual([
        expect.objectContaining({ x: at.x, y: at.y, width: 2, height: 2, hp: 500, maxHp: 500, training: null }),
      ]);
    }
  });

  it("trains nothing", () => {
    expect(TRAINS.powerPlant).toBeUndefined();
  });

  it("counts for Victory: a Player whose last Building is a Power Plant is in the Match until it falls", () => {
    const match = createMatch(openMap(20, 20), 1);
    addTestBuilding(match, 1, "powerPlant", { x: 14, y: 12 });
    const plant = own(match, 1, "powerPlant")[0]!;
    for (const b of getPlayerView(match, 1).buildings) {
      if (b.owner === 1 && b.id !== plant.id) removeTestBuilding(match, b.id);
    }
    run(match, 3);
    expect(getMatchStatus(match)).toEqual({ state: "running" });
    setTestBuildingHp(match, plant.id, 5);
    const raider = addTestUnit(match, 0, "raider", { x: 12, y: 12 });
    issueCommand(match, 0, { type: "attack", unitIds: [raider], targetId: plant.id });
    run(match, 1);
    expect(getMatchStatus(match)).toEqual({ state: "victory", winner: 0 });
  });
});

describe("what each Building supplies and draws", () => {
  it("is the spec's numbers: the HQ supplies 50 and a Power Plant 100, and the other Buildings draw", () => {
    const table = (Object.keys(BUILDING_STATS) as BuildingKind[]).map((kind) => [kind, powerSupply(kind), powerDraw(kind)]);
    expect(table).toEqual([
      ["hq", 50, 0],
      ["refinery", 0, 30],
      ["barracks", 0, 20],
      ["vehicleFactory", 0, 40],
      ["turret", 0, 20],
      ["hospital", 0, 20],
      ["powerPlant", 100, 0],
    ]);
  });
});

describe("a Player's power", () => {
  it("starts with the HQ's supply and the first Refinery's draw", () => {
    const match = createMatch(openMap(30, 30), 1);
    expect(power(match, 0)).toEqual({ supply: 50, draw: 30, short: false });
    expect(power(match, 1)).toEqual({ supply: 50, draw: 30, short: false });
  });

  it("is right after each Building is placed", () => {
    const match = createMatch(openMap(40, 40), 1);
    // Each step adds one Building beside the base and says what the readout must then be.
    const steps: readonly (readonly [BuildingKind, number, number, number, number, boolean])[] = [
      ["barracks", 0, 6, 50, 50, false],
      ["turret", 3, 6, 50, 70, true],
      ["powerPlant", 5, 6, 150, 70, false],
      ["vehicleFactory", 8, 0, 150, 110, false],
      ["hospital", 8, 4, 150, 130, false],
      ["refinery", 0, 9, 150, 160, true],
      ["powerPlant", 4, 9, 250, 160, false],
    ];
    for (const [kind, x, y, supply, draw, short] of steps) {
      addTestBuilding(match, 0, kind, { x, y });
      expect(power(match), `after the ${kind} at ${x},${y}`).toEqual({ supply, draw, short });
    }
  });

  it("counts a Building from the Tick the placing Command puts it down", () => {
    const match = createMatch(openMap(30, 30), 1);
    issueCommand(match, 0, { type: "startBuilding", kind: "powerPlant" });
    run(match, PLANT.buildTicks);
    // Finished but not placed: it is not standing, so it supplies nothing yet.
    expect(power(match)).toEqual({ supply: 50, draw: 30, short: false });
    expect(issueCommand(match, 0, { type: "placeBuilding", at: { x: 0, y: 6 } })).toEqual({ ok: true });
    expect(power(match)).toEqual({ supply: 150, draw: 30, short: false });
  });

  it("is right after a Building is destroyed: a lost Power Plant takes its supply with it, a lost Barracks its draw", () => {
    const match = createMatch(openMap(30, 30), 1);
    addTestBuilding(match, 1, "powerPlant", { x: 22, y: 20 });
    addTestBuilding(match, 1, "barracks", { x: 19, y: 20 });
    addTestBuilding(match, 1, "vehicleFactory", { x: 15, y: 20 });
    expect(power(match, 1)).toEqual({ supply: 150, draw: 90, short: false });
    const raider = addTestUnit(match, 0, "raider", { x: 21, y: 18 });
    const fell = (kind: BuildingKind) => {
      const target = own(match, 1, kind)[0]!;
      setTestBuildingHp(match, target.id, 5);
      issueCommand(match, 0, { type: "attack", unitIds: [raider], targetId: target.id });
      for (let t = 0; t < 400 && own(match, 1, kind).length > 0; t++) run(match, 1);
      expect(own(match, 1, kind)).toEqual([]);
    };
    fell("powerPlant");
    expect(power(match, 1)).toEqual({ supply: 50, draw: 90, short: true });
    fell("barracks");
    expect(power(match, 1)).toEqual({ supply: 50, draw: 70, short: true });
  });

  it("is right on the Command that sells a Building: a sold Power Plant takes its supply with it, a sold Turret its draw", () => {
    const match = createMatch(openMap(30, 30), 1);
    addTestBuilding(match, 0, "powerPlant", { x: 0, y: 6 });
    addTestBuilding(match, 0, "barracks", { x: 3, y: 6 });
    addTestBuilding(match, 0, "turret", { x: 6, y: 6 });
    expect(power(match)).toEqual({ supply: 150, draw: 70, short: false });
    const sell = (kind: BuildingKind) =>
      issueCommand(match, 0, { type: "sell", buildingId: own(match, 0, kind)[0]!.id });
    // No Tick is run: the view asked for right after the Command already has the new sums.
    expect(sell("powerPlant")).toEqual({ ok: true });
    expect(power(match)).toEqual({ supply: 50, draw: 70, short: true });
    expect(sell("turret")).toEqual({ ok: true });
    expect(power(match)).toEqual({ supply: 50, draw: 50, short: false });
    // Half of the Power Plant's 600 and of the Turret's 500 came back.
    expect(getPlayerView(match, 0).credits).toBe(ECONOMY.startingCredits + 300 + 250);
  });

  it("does not fall as a Power Plant loses health", () => {
    const match = createMatch(openMap(30, 30), 1);
    addTestBuilding(match, 0, "powerPlant", { x: 0, y: 6 });
    setTestBuildingHp(match, own(match, 0, "powerPlant")[0]!.id, 1);
    expect(power(match)).toEqual({ supply: 150, draw: 30, short: false });
  });

  it("is short only when draw is more than supply, not when they are level", () => {
    const match = createMatch(openMap(30, 30), 1);
    addTestBuilding(match, 0, "barracks", { x: 0, y: 6 });
    expect(power(match)).toEqual({ supply: 50, draw: 50, short: false });
    addTestBuilding(match, 0, "turret", { x: 3, y: 6 });
    expect(power(match).short).toBe(true);
  });

  it("is a Player's own: the other Player's view carries none of its numbers", () => {
    const match = createMatch(openMap(30, 30), 1);
    addTestBuilding(match, 1, "powerPlant", { x: 22, y: 20 });
    addTestBuilding(match, 1, "powerPlant", { x: 19, y: 20 });
    addTestBuilding(match, 1, "vehicleFactory", { x: 15, y: 20 });
    // A Raider beside them, so Player 0 sees every one of those Buildings.
    addTestUnit(match, 0, "raider", { x: 20, y: 18 });
    run(match, 1);
    expect(power(match, 1)).toEqual({ supply: 250, draw: 70, short: false });
    const view = getPlayerView(match, 0);
    expect(view.buildings.filter((b) => b.owner === 1 && b.kind === "powerPlant")).toHaveLength(2);
    // Its own numbers only, and they are another Player's sums.
    expect(view.power).toEqual({ supply: 50, draw: 30, short: false });
    // Nowhere else in the view is there a power number: the one place that names power is the Player's own.
    const { power: _own, ...rest } = view;
    expect(JSON.stringify(rest)).not.toMatch(/"(power|supply|draw|short)"/);
  });

  it("changes nothing yet when short: the HQ still builds at full speed", () => {
    const match = createMatch(openMap(30, 30), 1);
    addTestBuilding(match, 0, "vehicleFactory", { x: 8, y: 0 });
    expect(power(match).short).toBe(true);
    issueCommand(match, 0, { type: "startBuilding", kind: "barracks" });
    run(match, BUILDING_STATS.barracks.buildTicks);
    expect(getPlayerView(match, 0).production).toEqual({ kind: "barracks", progress: 1, ready: true });
  });
});
