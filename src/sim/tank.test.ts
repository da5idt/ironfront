import { describe, expect, it } from "vitest";
import {
  type BuildingKind,
  getPlayerView,
  isArmed,
  issueCommand,
  type Match,
  type PlayerId,
  TICKS_PER_SECOND,
  TRAINS,
  type UnitKind,
} from "./index";
import { addTestBuilding, addTestUnit, find, hp, hurt, run, setTestCredits, snapshot, stage, tend } from "./testing/setup";
import { BUILDING_STATS, UNIT_STATS } from "./tuning";

// Staged along row 20 of the open Map, far from both starting bases.
const ROW = 20;
const COL = 20;

/** Adds a Building for the Player and returns its id. */
function building(match: Match, owner: PlayerId, kind: BuildingKind, x: number, y: number): number {
  addTestBuilding(match, owner, kind, { x, y });
  return getPlayerView(match, owner).buildings.find((b) => b.x === x && b.y === y)!.id;
}

const buildingHp = (match: Match, owner: PlayerId, id: number): number =>
  getPlayerView(match, owner).buildings.find((b) => b.id === id)!.hp;

describe("damage by target", () => {
  // What each weapon took off a target with one shot before weapons had multipliers: its damage, whatever it hit.
  const BEFORE: readonly (readonly [UnitKind, number])[] = [
    ["rifleman", 6],
    ["raider", 10],
    ["troopCarrier", 5],
  ];

  for (const [kind, damage] of BEFORE) {
    it(`leaves the ${UNIT_STATS[kind].name} taking ${damage} off Infantry, a Vehicle and a Building alike`, () => {
      for (const target of ["medic", "harvester"] as const) {
        const match = stage();
        addTestUnit(match, 0, kind, { x: COL, y: ROW });
        const id = addTestUnit(match, 1, target, { x: COL + 3, y: ROW });
        run(match, 1);
        expect(hp(match, id)).toBe(UNIT_STATS[target].maxHp - damage);
      }
      const match = stage();
      addTestUnit(match, 0, kind, { x: COL, y: ROW });
      const barracks = building(match, 1, "barracks", COL + 3, ROW);
      run(match, 1);
      expect(buildingHp(match, 1, barracks)).toBe(600 - damage);
    });
  }

  it("leaves the Turret taking 15 off Infantry and a Vehicle alike", () => {
    for (const target of ["medic", "harvester"] as const) {
      const match = stage();
      addTestBuilding(match, 0, "turret", { x: COL, y: ROW });
      const id = addTestUnit(match, 1, target, { x: COL + 3, y: ROW });
      run(match, 1);
      expect(hp(match, id)).toBe(UNIT_STATS[target].maxHp - 15);
    }
  });

  it("gives every weapon that is not the Tank's or the Rocket Gunner's a multiplier of 1 for each of the three", () => {
    const even = { infantry: 1, vehicle: 1, building: 1 };
    const uneven: readonly UnitKind[] = ["tank", "rocketGunner"];
    for (const kind of Object.keys(UNIT_STATS) as UnitKind[]) if (!uneven.includes(kind)) expect(UNIT_STATS[kind].against).toEqual(even);
    for (const kind of Object.keys(BUILDING_STATS) as BuildingKind[]) expect(BUILDING_STATS[kind].against).toEqual(even);
  });
});

describe("the Tank", () => {
  it("is a slow, costly, heavily armoured Vehicle with a cannon", () => {
    expect(UNIT_STATS.tank).toMatchObject({
      name: "Tank",
      class: "vehicle",
      cost: 900,
      trainTicks: 14 * TICKS_PER_SECOND,
      maxHp: 400,
      speed: 2,
      sight: 5,
      damage: 30,
      range: 4.5,
      reloadTicks: 1.5 * TICKS_PER_SECOND,
      against: { infantry: 0.25, vehicle: 1, building: 1 },
    });
    expect(isArmed(UNIT_STATS.tank)).toBe(true);
  });

  it("takes 30 health off a Raider with a shot, and fires again 1.5 seconds later", () => {
    const match = stage();
    addTestUnit(match, 0, "tank", { x: COL, y: ROW });
    const raider = addTestUnit(match, 1, "raider", { x: COL + 4, y: ROW });
    run(match, 1);
    expect(hp(match, raider)).toBe(120 - 30);
    run(match, 29);
    expect(hp(match, raider)).toBe(120 - 30);
    run(match, 1);
    expect(hp(match, raider)).toBe(120 - 60);
  });

  it("takes 30 health off a Building with a shot", () => {
    const match = stage();
    addTestUnit(match, 0, "tank", { x: COL, y: ROW });
    const barracks = building(match, 1, "barracks", COL + 4, ROW);
    run(match, 1);
    expect(buildingHp(match, 1, barracks)).toBe(600 - 30);
  });

  it("takes a quarter of that, 7.5 health, off a Rifleman", () => {
    const match = stage();
    addTestUnit(match, 0, "tank", { x: COL, y: ROW });
    // Four Cells off: within the cannon's range and beyond the rifle's.
    const rifleman = addTestUnit(match, 1, "rifleman", { x: COL + 4, y: ROW });
    run(match, 1);
    expect(hp(match, rifleman)).toBe(50 - 7.5);
  });

  it("is trained at the Vehicle Factory as its fifth Unit, for 900 Credits in 14 seconds", () => {
    expect(TRAINS.vehicleFactory).toEqual(["raider", "harvester", "mechanic", "troopCarrier", "tank"]);
    const match = stage();
    const vehicleFactory = building(match, 0, "vehicleFactory", COL, ROW);
    setTestCredits(match, 0, 1000);
    // A Power Plant, so the Vehicle Factory's draw does not leave the Player short of power and training at half speed.
    addTestBuilding(match, 0, "powerPlant", { x: 0, y: 8 });
    expect(issueCommand(match, 0, { type: "train", buildingId: vehicleFactory, kind: "tank" })).toEqual({ ok: true });
    expect(getPlayerView(match, 0).credits).toBe(100);
    const tanks = () => getPlayerView(match, 0).units.filter((u) => u.kind === "tank");
    run(match, 14 * TICKS_PER_SECOND - 1);
    expect(tanks()).toHaveLength(0);
    run(match, 1);
    expect(tanks()).toHaveLength(1);
    expect(tanks()[0]!.hp).toBe(400);
  });

  it("is not trained at the Barracks", () => {
    const match = stage();
    const barracks = building(match, 0, "barracks", COL, ROW);
    expect(issueCommand(match, 0, { type: "train", buildingId: barracks, kind: "tank" }).ok).toBe(false);
  });

  it("is Repaired by a Mechanic, like any Vehicle", () => {
    const match = stage();
    const tank = hurt(match, 0, "tank", COL, ROW, 100);
    const mechanic = addTestUnit(match, 0, "mechanic", { x: COL + 1, y: ROW });
    expect(tend(match, [mechanic], tank)).toEqual({ ok: true });
    run(match, 2 * TICKS_PER_SECOND);
    // A Mechanic restores 10 health a second in a Vehicle.
    expect(hp(match, tank)).toBeCloseTo(120, 5);
  });

  it("is not Healed by a Medic", () => {
    const match = stage();
    const tank = hurt(match, 0, "tank", COL, ROW, 100);
    const medic = addTestUnit(match, 0, "medic", { x: COL + 1, y: ROW });
    tend(match, [medic], tank);
    run(match, 2 * TICKS_PER_SECOND);
    expect(hp(match, tank)).toBe(100);
  });

  it("cannot Board a Troop Carrier: the Command is rejected and it stays where it is", () => {
    const match = stage();
    const carrier = addTestUnit(match, 0, "troopCarrier", { x: COL, y: ROW });
    const tank = addTestUnit(match, 0, "tank", { x: COL - 3, y: ROW });
    const before = snapshot(match);
    expect(issueCommand(match, 0, { type: "board", unitIds: [tank], targetId: carrier }).ok).toBe(false);
    expect(snapshot(match)).toBe(before);
    run(match, 40);
    expect(find(match, tank)).toMatchObject({ x: COL - 3 + 0.5, y: ROW + 0.5 });
    expect(find(match, carrier)!.passengers).toEqual([]);
  });
});
