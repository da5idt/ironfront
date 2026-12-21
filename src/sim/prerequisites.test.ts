import { describe, expect, it } from "vitest";
import {
  type BuildingKind,
  createMatch,
  getPlayerView,
  HQ_BUILDS,
  issueCommand,
  type Match,
  type PlayerId,
  PREREQUISITES,
  TRAINS,
  type UnitKind,
} from "./index";
import { openMap } from "./testing/maps";
import { addTestBuilding, removeTestBuilding, run, setTestCredits } from "./testing/setup";
import { BUILDING_STATS, UNIT_STATS } from "./tuning";

// Prerequisites through the Simulation's seam. A Match on openMap gives each
// Player an HQ and a Refinery; Player 0's are in the top left corner.

const PLENTY = 50_000;
/** Free ground near Player 0's HQ, one site for each Building a test stages. */
const SITES = [
  { x: 10, y: 0 },
  { x: 14, y: 0 },
  { x: 18, y: 0 },
  { x: 10, y: 5 },
  { x: 14, y: 5 },
  { x: 18, y: 5 },
];

/** A Match where Player 0 has Credits to spare and these Buildings beside its HQ and Refinery. */
function matchWith(extra: readonly BuildingKind[] = []): Match {
  const match = createMatch(openMap(40, 40), 1);
  setTestCredits(match, 0, PLENTY);
  extra.forEach((kind, i) => addTestBuilding(match, 0, kind, SITES[i]!));
  return match;
}

const own = (match: Match, kind: BuildingKind, player: PlayerId = 0) =>
  getPlayerView(match, player).buildings.filter((b) => b.owner === player && b.kind === kind);

const start = (match: Match, kind: BuildingKind) => issueCommand(match, 0, { type: "startBuilding", kind });

const train = (match: Match, at: BuildingKind, kind: UnitKind) =>
  issueCommand(match, 0, { type: "train", buildingId: own(match, at)[0]!.id, kind });

describe("the prerequisite table", () => {
  it("is as the spec sets it: three Buildings and one Unit need another Building first", () => {
    expect(PREREQUISITES).toEqual({
      buildings: { vehicleFactory: ["refinery", "powerPlant"], turret: ["barracks"], hospital: ["barracks"] },
      units: { rocketGunner: ["vehicleFactory"] },
    });
  });
});

describe("a locked start-building Command", () => {
  it("is rejected for a Vehicle Factory without a Power Plant, naming it, and spends nothing", () => {
    const match = matchWith();
    expect(start(match, "vehicleFactory")).toEqual({ ok: false, reason: "needs a Power Plant" });
    expect(getPlayerView(match, 0).credits).toBe(PLENTY);
    expect(getPlayerView(match, 0).production).toBeNull();
  });

  it("names everything that is missing: a Vehicle Factory with neither Refinery nor Power Plant", () => {
    const match = matchWith();
    removeTestBuilding(match, own(match, "refinery")[0]!.id);
    expect(start(match, "vehicleFactory")).toEqual({ ok: false, reason: "needs a Refinery and a Power Plant" });
    addTestBuilding(match, 0, "powerPlant", SITES[0]!);
    expect(start(match, "vehicleFactory")).toEqual({ ok: false, reason: "needs a Refinery" });
  });

  it("is accepted for a Vehicle Factory once a Refinery and a Power Plant stand", () => {
    const match = matchWith(["powerPlant"]);
    expect(start(match, "vehicleFactory")).toEqual({ ok: true });
    expect(getPlayerView(match, 0).production?.kind).toBe("vehicleFactory");
  });

  it.each(["turret", "hospital"] as const)("is rejected for a %s without a Barracks and accepted with one", (kind) => {
    const match = matchWith();
    expect(start(match, kind)).toEqual({ ok: false, reason: "needs a Barracks" });
    expect(getPlayerView(match, 0).credits).toBe(PLENTY);
    addTestBuilding(match, 0, "barracks", SITES[0]!);
    expect(start(match, kind)).toEqual({ ok: true });
  });

  it("goes by the Player's own Buildings: the other Player's Barracks unlocks nothing", () => {
    const match = matchWith();
    addTestBuilding(match, 1, "barracks", { x: 20, y: 20 });
    expect(start(match, "turret")).toEqual({ ok: false, reason: "needs a Barracks" });
  });

  it.each(["refinery", "barracks", "powerPlant", "wall"] as const)("a %s needs nothing but the HQ", (kind) => {
    const match = matchWith();
    removeTestBuilding(match, own(match, "refinery")[0]!.id);
    expect(start(match, kind)).toEqual({ ok: true });
  });
});

describe("a locked train Command", () => {
  it("is rejected for a Rocket Gunner without a Vehicle Factory, naming it, and spends nothing", () => {
    const match = matchWith(["barracks"]);
    expect(train(match, "barracks", "rocketGunner")).toEqual({ ok: false, reason: "needs a Vehicle Factory" });
    expect(getPlayerView(match, 0).credits).toBe(PLENTY);
    expect(own(match, "barracks")[0]!.training!.queue).toEqual([]);
  });

  it("is accepted for a Rocket Gunner once a Vehicle Factory stands", () => {
    const match = matchWith(["barracks", "vehicleFactory"]);
    expect(train(match, "barracks", "rocketGunner")).toEqual({ ok: true });
    expect(own(match, "barracks")[0]!.training!.queue).toEqual(["rocketGunner"]);
  });

  it("the Rifleman and the Tank need only the Building that trains them", () => {
    const match = matchWith(["barracks", "vehicleFactory"]);
    removeTestBuilding(match, own(match, "refinery")[0]!.id);
    expect(train(match, "barracks", "rifleman")).toEqual({ ok: true });
    expect(train(match, "vehicleFactory", "tank")).toEqual({ ok: true });
  });
});

describe("losing a prerequisite", () => {
  it("locks the Building again", () => {
    const match = matchWith(["barracks"]);
    expect(getPlayerView(match, 0).locked.buildings.turret).toBeUndefined();
    removeTestBuilding(match, own(match, "barracks")[0]!.id);
    expect(start(match, "turret")).toEqual({ ok: false, reason: "needs a Barracks" });
  });

  it("locks it again when the prerequisite is sold", () => {
    const match = matchWith(["barracks", "vehicleFactory"]);
    expect(issueCommand(match, 0, { type: "sell", buildingId: own(match, "vehicleFactory")[0]!.id })).toEqual({ ok: true });
    expect(train(match, "barracks", "rocketGunner")).toEqual({ ok: false, reason: "needs a Vehicle Factory" });
  });

  it("a Building in production finishes and is placed after its prerequisite is destroyed", () => {
    const match = matchWith(["barracks"]);
    expect(start(match, "turret")).toEqual({ ok: true });
    run(match, 5);
    removeTestBuilding(match, own(match, "barracks")[0]!.id);
    run(match, BUILDING_STATS.turret.buildTicks - 5);
    expect(getPlayerView(match, 0).production).toEqual({ kind: "turret", progress: 1, ready: true });
    expect(issueCommand(match, 0, { type: "placeBuilding", at: { x: 4, y: 4 } })).toEqual({ ok: true });
    expect(own(match, "turret")).toHaveLength(1);
    expect(getPlayerView(match, 0).credits).toBe(PLENTY - BUILDING_STATS.turret.cost);
  });

  it("a Building in production finishes after its prerequisite is sold", () => {
    const match = matchWith(["powerPlant"]);
    expect(start(match, "vehicleFactory")).toEqual({ ok: true });
    expect(issueCommand(match, 0, { type: "sell", buildingId: own(match, "powerPlant")[0]!.id })).toEqual({ ok: true });
    run(match, BUILDING_STATS.vehicleFactory.buildTicks);
    expect(getPlayerView(match, 0).production).toEqual({ kind: "vehicleFactory", progress: 1, ready: true });
  });

  it("Units in training and queued come out after their prerequisite is destroyed", () => {
    // The Power Plant keeps the Player in power, so training runs at full speed and the Ticks below are exact.
    const match = matchWith(["barracks", "vehicleFactory", "powerPlant"]);
    expect(train(match, "barracks", "rocketGunner")).toEqual({ ok: true });
    expect(train(match, "barracks", "rocketGunner")).toEqual({ ok: true });
    run(match, 5);
    removeTestBuilding(match, own(match, "vehicleFactory")[0]!.id);
    const gunners = () => getPlayerView(match, 0).units.filter((u) => u.owner === 0 && u.kind === "rocketGunner");
    run(match, UNIT_STATS.rocketGunner.trainTicks - 5);
    expect(gunners()).toHaveLength(1);
    run(match, UNIT_STATS.rocketGunner.trainTicks);
    expect(gunners()).toHaveLength(2);
    // Nothing came back and nothing more was asked for: two were paid for, two came out.
    expect(getPlayerView(match, 0).credits).toBe(PLENTY - 2 * UNIT_STATS.rocketGunner.cost);
    expect(train(match, "barracks", "rocketGunner")).toEqual({ ok: false, reason: "needs a Vehicle Factory" });
  });
});

describe("the view's locked list", () => {
  const BUILDING_KINDS = Object.keys(BUILDING_STATS) as BuildingKind[];
  const UNIT_KINDS = Object.keys(UNIT_STATS) as UnitKind[];
  /** What the spec says each kind needs, written out here and not read from the table under test. */
  const NEEDS: Partial<Record<BuildingKind | UnitKind, readonly BuildingKind[]>> = {
    vehicleFactory: ["refinery", "powerPlant"],
    turret: ["barracks"],
    hospital: ["barracks"],
    rocketGunner: ["vehicleFactory"],
  };

  /** Every way of owning or not owning the three Buildings something needs, beside the HQ. */
  const BASES: readonly (readonly BuildingKind[])[] = [
    [],
    ["refinery"],
    ["powerPlant"],
    ["barracks"],
    ["refinery", "powerPlant"],
    ["refinery", "barracks"],
    ["refinery", "powerPlant", "barracks"],
    ["refinery", "powerPlant", "barracks", "vehicleFactory"],
    ["vehicleFactory"],
  ];

  it.each(BASES.map((b) => [b.join(", ") || "only its HQ", b] as const))(
    "lists, for every Building and Unit kind, exactly what a Player with %s still lacks for it",
    (_, base) => {
      const match = createMatch(openMap(40, 40), 1);
      setTestCredits(match, 0, PLENTY);
      removeTestBuilding(match, own(match, "refinery")[0]!.id);
      base.forEach((kind, i) => addTestBuilding(match, 0, kind, SITES[i]!));
      const { locked } = getPlayerView(match, 0);
      const lacks = (kind: BuildingKind | UnitKind) => (NEEDS[kind] ?? []).filter((need) => !base.includes(need));
      for (const kind of BUILDING_KINDS) {
        expect(locked.buildings[kind] ?? [], kind).toEqual(lacks(kind));
        // Listed only when something is missing, so "is it locked?" is "is it listed?".
        expect(kind in locked.buildings, kind).toBe(lacks(kind).length > 0);
      }
      for (const kind of UNIT_KINDS) {
        expect(locked.units[kind] ?? [], kind).toEqual(lacks(kind));
        expect(kind in locked.units, kind).toBe(lacks(kind).length > 0);
      }
    },
  );

  it("agrees with the Commands: what it lists is rejected, what it does not is accepted", () => {
    for (const base of BASES) {
      for (const kind of HQ_BUILDS) {
        const match = matchWith(base.filter((k) => k !== "refinery"));
        const listed = kind in getPlayerView(match, 0).locked.buildings;
        expect(start(match, kind).ok, `${kind} with ${base.join(", ")}`).toBe(!listed);
      }
      for (const [trainer, kinds] of Object.entries(TRAINS) as [BuildingKind, readonly UnitKind[]][]) {
        const match = matchWith(base.filter((k) => k !== "refinery"));
        if (own(match, trainer).length === 0) addTestBuilding(match, 0, trainer, SITES[5]!);
        for (const kind of kinds) {
          const listed = kind in getPlayerView(match, 0).locked.units;
          expect(train(match, trainer, kind).ok, `${kind} with ${base.join(", ")}`).toBe(!listed);
        }
      }
    }
  });

  it("is the Player's own: nothing in it follows from the other Player's Buildings", () => {
    const match = matchWith(["barracks", "powerPlant"]);
    expect(getPlayerView(match, 0).locked).toEqual({ buildings: {}, units: { rocketGunner: ["vehicleFactory"] } });
    expect(getPlayerView(match, 1).locked).toEqual({
      buildings: { vehicleFactory: ["powerPlant"], turret: ["barracks"], hospital: ["barracks"] },
      units: { rocketGunner: ["vehicleFactory"] },
    });
  });
});
