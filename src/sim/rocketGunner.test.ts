import { describe, expect, it } from "vitest";
import {
  type BuildingKind,
  getPlayerView,
  isArmed,
  isInfantry,
  issueCommand,
  type Match,
  type PlayerId,
  TICKS_PER_SECOND,
  TRAINS,
} from "./index";
import { addTestBuilding, addTestUnit, find, hp, hurt, LONG_DRIVE, run, runUntil, setTestCredits, snapshot, stage, tend } from "./testing/setup";
import { UNIT_STATS } from "./tuning";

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

describe("the Rocket Gunner", () => {
  it("is fragile Infantry with a slow, hard-hitting launcher", () => {
    expect(UNIT_STATS.rocketGunner).toMatchObject({
      name: "Rocket Gunner",
      class: "infantry",
      cost: 250,
      trainTicks: 7 * TICKS_PER_SECOND,
      maxHp: 45,
      speed: 1.3,
      sight: 5,
      damage: 24,
      range: 4.5,
      reloadTicks: 2 * TICKS_PER_SECOND,
      against: { infantry: 0.25, vehicle: 1, building: 0.75 },
    });
    expect(isArmed(UNIT_STATS.rocketGunner)).toBe(true);
    expect(isInfantry("rocketGunner")).toBe(true);
  });

  it("takes 24 health off a Vehicle with a shot, and fires again 2 seconds later", () => {
    const match = stage();
    addTestUnit(match, 0, "rocketGunner", { x: COL, y: ROW });
    const harvester = addTestUnit(match, 1, "harvester", { x: COL + 4, y: ROW });
    run(match, 1);
    expect(hp(match, harvester)).toBe(300 - 24);
    run(match, 39);
    expect(hp(match, harvester)).toBe(300 - 24);
    run(match, 1);
    expect(hp(match, harvester)).toBe(300 - 48);
  });

  it("takes three quarters of that, 18 health, off a Building", () => {
    const match = stage();
    addTestUnit(match, 0, "rocketGunner", { x: COL, y: ROW });
    const barracks = building(match, 1, "barracks", COL + 4, ROW);
    run(match, 1);
    expect(buildingHp(match, 1, barracks)).toBe(600 - 18);
  });

  it("takes a quarter of it, 6 health, off Infantry", () => {
    const match = stage();
    addTestUnit(match, 0, "rocketGunner", { x: COL, y: ROW });
    const medic = addTestUnit(match, 1, "medic", { x: COL + 4, y: ROW });
    run(match, 1);
    expect(hp(match, medic)).toBe(40 - 6);
  });

  it("is trained at the Barracks as its second Unit, for 250 Credits in 7 seconds", () => {
    expect(TRAINS.barracks).toEqual(["rifleman", "rocketGunner"]);
    const match = stage();
    const barracks = building(match, 0, "barracks", COL, ROW);
    // It needs a Vehicle Factory standing; the Power Plant keeps the three in power, so the seconds below are exact.
    building(match, 0, "vehicleFactory", COL + 4, ROW);
    building(match, 0, "powerPlant", COL + 8, ROW);
    setTestCredits(match, 0, 300);
    expect(issueCommand(match, 0, { type: "train", buildingId: barracks, kind: "rocketGunner" })).toEqual({ ok: true });
    expect(getPlayerView(match, 0).credits).toBe(50);
    const gunners = () => getPlayerView(match, 0).units.filter((u) => u.kind === "rocketGunner");
    run(match, 7 * TICKS_PER_SECOND - 1);
    expect(gunners()).toHaveLength(0);
    run(match, 1);
    expect(gunners()).toHaveLength(1);
    expect(gunners()[0]!.hp).toBe(45);
  });

  it("is not trained at the Vehicle Factory", () => {
    const match = stage();
    const vehicleFactory = building(match, 0, "vehicleFactory", COL, ROW);
    const before = snapshot(match);
    expect(issueCommand(match, 0, { type: "train", buildingId: vehicleFactory, kind: "rocketGunner" }).ok).toBe(false);
    expect(snapshot(match)).toBe(before);
  });
});

describe("a Rocket Gunner in a fight (seed 1)", () => {
  const attack = (match: Match, player: PlayerId, unitIds: number[], targetId: number): void => {
    expect(issueCommand(match, player, { type: "attack", unitIds, targetId })).toEqual({ ok: true });
  };

  /** Runs until one Player has nobody left and returns the Units still standing. */
  function fightOut(match: Match, ids: readonly number[]): number[] {
    const standing = () => ids.filter((id) => find(match, id) !== undefined);
    const owners = () => new Set(standing().map((id) => find(match, id)!.owner));
    runUntil(match, () => owners().size < 2, 60 * TICKS_PER_SECOND);
    return standing();
  }

  it("loses to a Rifleman, one against one", () => {
    const match = stage();
    const gunner = addTestUnit(match, 0, "rocketGunner", { x: COL, y: ROW });
    // Out of both ranges and within both sights. The longer launcher gets the first shot in.
    const rifleman = addTestUnit(match, 1, "rifleman", { x: COL + 5, y: ROW });
    attack(match, 0, [gunner], rifleman);
    attack(match, 1, [rifleman], gunner);
    expect(fightOut(match, [gunner, rifleman])).toEqual([rifleman]);
  });

  it("beats a Raider, two against one", () => {
    const match = stage();
    const gunners = [addTestUnit(match, 0, "rocketGunner", { x: COL, y: ROW }), addTestUnit(match, 0, "rocketGunner", { x: COL, y: ROW + 1 })];
    const raider = addTestUnit(match, 1, "raider", { x: COL + 5, y: ROW });
    attack(match, 0, gunners, raider);
    attack(match, 1, [raider], gunners[0]!);
    const left = fightOut(match, [...gunners, raider]);
    expect(left).not.toContain(raider);
    expect(left.length).toBeGreaterThanOrEqual(1);
  });

  it("plays out the same from the same seed", () => {
    const fight = () => {
      const match = stage();
      const gunners = [addTestUnit(match, 0, "rocketGunner", { x: COL, y: ROW }), addTestUnit(match, 0, "rocketGunner", { x: COL, y: ROW + 1 })];
      const raider = addTestUnit(match, 1, "raider", { x: COL + 5, y: ROW });
      attack(match, 0, gunners, raider);
      attack(match, 1, [raider], gunners[0]!);
      run(match, 5 * TICKS_PER_SECOND);
      return snapshot(match);
    };
    expect(fight()).toBe(fight());
  });
});

describe("a Rocket Gunner under the Infantry rules", () => {
  it("Boards a Troop Carrier and gets out again when it Unloads", () => {
    const match = stage();
    const carrier = addTestUnit(match, 0, "troopCarrier", { x: COL, y: ROW });
    const gunner = addTestUnit(match, 0, "rocketGunner", { x: COL - 3, y: ROW });
    expect(issueCommand(match, 0, { type: "board", unitIds: [gunner], targetId: carrier })).toEqual({ ok: true });
    runUntil(match, () => find(match, carrier)!.passengers!.length === 1);
    expect(find(match, carrier)!.passengers).toMatchObject([{ id: gunner, kind: "rocketGunner" }]);
    expect(issueCommand(match, 0, { type: "unload", unitIds: [carrier] })).toEqual({ ok: true });
    runUntil(match, () => find(match, gunner) !== undefined && find(match, carrier)!.passengers!.length === 0);
    expect(find(match, gunner)!.hp).toBe(45);
  });

  it("is Healed by a Medic, 8 health a second", () => {
    const match = stage();
    const gunner = hurt(match, 0, "rocketGunner", COL, ROW, 10);
    const medic = addTestUnit(match, 0, "medic", { x: COL + 1, y: ROW });
    expect(tend(match, [medic], gunner)).toEqual({ ok: true });
    run(match, 2 * TICKS_PER_SECOND);
    expect(hp(match, gunner)).toBeCloseTo(26, 5);
  });

  it("is not Repaired by a Mechanic", () => {
    const match = stage();
    const gunner = hurt(match, 0, "rocketGunner", COL, ROW, 10);
    const mechanic = addTestUnit(match, 0, "mechanic", { x: COL + 1, y: ROW });
    tend(match, [mechanic], gunner);
    run(match, 2 * TICKS_PER_SECOND);
    expect(hp(match, gunner)).toBe(10);
  });

  it("is taken by an idle Troop Carrier Collecting where it stops, like any Infantry", () => {
    const match = stage();
    const gunner = addTestUnit(match, 0, "rocketGunner", { x: COL + 1, y: ROW });
    const carrier = addTestUnit(match, 0, "troopCarrier", { x: COL - 2 * LONG_DRIVE, y: ROW });
    expect(issueCommand(match, 0, { type: "move", unitIds: [carrier], target: { x: COL, y: ROW } })).toEqual({ ok: true });
    runUntil(match, () => find(match, carrier)!.passengers!.length === 1);
    expect(find(match, carrier)!.passengers).toMatchObject([{ id: gunner, kind: "rocketGunner" }]);
    expect(find(match, carrier)).toMatchObject({ x: COL + 0.5, y: ROW + 0.5 });
  });
});
