import type { BuildingKind, TargetClass, UnitClass, UnitKind } from "./types";

// Every balance number lives here so a tweak is a one-line change.
// Times are in Ticks (20 per second); distances in Cells.

export const TICKS_PER_SECOND = 20;

/** What a weapon does; Units and Turrets share the shape so one firing rule serves both. */
export interface WeaponStats {
  readonly damage: number;
  readonly range: number;
  readonly reloadTicks: number;
  /** What its damage is multiplied by for what the shot hits: 1 is full damage. */
  readonly against: DamageMultipliers;
}

/** A weapon's damage multiplier for each class of target. */
export type DamageMultipliers = Readonly<Record<TargetClass, number>>;

/** Full damage to everything: what every weapon had before weapons told their targets apart. */
const EVEN: DamageMultipliers = { infantry: 1, vehicle: 1, building: 1 };

/**
 * Whether these numbers make a weapon at all. An unarmed Unit or Building has
 * no damage, and every rule that asks "can it shoot?" asks here, so a new
 * unarmed kind needs no list of kinds anywhere.
 */
export function isArmed(weapon: WeaponStats): boolean {
  return weapon.damage > 0;
}

export interface UnitStats extends WeaponStats {
  readonly name: string;
  readonly class: UnitClass;
  readonly cost: number;
  readonly trainTicks: number;
  readonly maxHp: number;
  /** Cells per second on open ground. */
  readonly speed: number;
  readonly sight: number;
}

export interface BuildingStats extends WeaponStats {
  readonly name: string;
  readonly cost: number;
  readonly buildTicks: number;
  readonly maxHp: number;
  /** Footprint in Cells. */
  readonly width: number;
  readonly height: number;
  readonly sight: number;
}

export const UNIT_STATS: Readonly<Record<UnitKind, UnitStats>> = {
  rifleman: {
    name: "Rifleman",
    class: "infantry",
    cost: 100,
    trainTicks: 5 * TICKS_PER_SECOND,
    maxHp: 50,
    speed: 1.5,
    damage: 6,
    against: EVEN,
    range: 3.5,
    reloadTicks: 15,
    sight: 5,
  },
  medic: {
    name: "Medic",
    class: "infantry",
    cost: 200,
    trainTicks: 6 * TICKS_PER_SECOND,
    maxHp: 40,
    speed: 1.5,
    damage: 0,
    against: EVEN,
    range: 0,
    reloadTicks: 0,
    sight: 5,
  },
  mechanic: {
    name: "Mechanic",
    class: "infantry",
    cost: 300,
    trainTicks: 7 * TICKS_PER_SECOND,
    maxHp: 50,
    speed: 1.5,
    damage: 0,
    against: EVEN,
    range: 0,
    reloadTicks: 0,
    sight: 5,
  },
  raider: {
    name: "Raider",
    class: "vehicle",
    cost: 300,
    trainTicks: 8 * TICKS_PER_SECOND,
    maxHp: 120,
    speed: 4,
    damage: 10,
    against: EVEN,
    range: 4,
    reloadTicks: 12,
    sight: 6,
  },
  harvester: {
    name: "Harvester",
    class: "vehicle",
    cost: 700,
    trainTicks: 12 * TICKS_PER_SECOND,
    maxHp: 300,
    speed: 2,
    damage: 0,
    against: EVEN,
    range: 0,
    reloadTicks: 0,
    sight: 3,
  },
  troopCarrier: {
    name: "Troop Carrier",
    class: "vehicle",
    cost: 600,
    trainTicks: 10 * TICKS_PER_SECOND,
    maxHp: 220,
    speed: 3.5,
    // A light gun: it is there to answer Infantry, and is no match for a Raider.
    damage: 5,
    against: EVEN,
    range: 4,
    reloadTicks: 12,
    sight: 6,
  },
  tank: {
    name: "Tank",
    class: "vehicle",
    cost: 900,
    trainTicks: 14 * TICKS_PER_SECOND,
    maxHp: 400,
    speed: 2,
    // A cannon: made for Vehicles and Buildings, and wasted on Infantry.
    damage: 30,
    against: { infantry: 0.25, vehicle: 1, building: 1 },
    range: 4.5,
    reloadTicks: 1.5 * TICKS_PER_SECOND,
    sight: 5,
  },
  rocketGunner: {
    name: "Rocket Gunner",
    class: "infantry",
    cost: 250,
    trainTicks: 7 * TICKS_PER_SECOND,
    // Fragile, and slower on foot than a Rifleman under the launcher's weight: it needs an escort.
    maxHp: 45,
    speed: 1.3,
    // A rocket: made for Vehicles, good against Buildings, and nearly wasted on Infantry.
    damage: 24,
    against: { infantry: 0.25, vehicle: 1, building: 0.75 },
    range: 4.5,
    reloadTicks: 2 * TICKS_PER_SECOND,
    sight: 5,
  },
};

export const BUILDING_STATS: Readonly<Record<BuildingKind, BuildingStats>> = {
  hq: {
    name: "HQ",
    cost: 3000,
    buildTicks: 0,
    maxHp: 1500,
    width: 3,
    height: 3,
    sight: 6,
    damage: 0,
    against: EVEN,
    range: 0,
    reloadTicks: 0,
  },
  refinery: {
    name: "Refinery",
    cost: 1200,
    buildTicks: 20 * TICKS_PER_SECOND,
    maxHp: 900,
    width: 3,
    height: 2,
    sight: 4,
    damage: 0,
    against: EVEN,
    range: 0,
    reloadTicks: 0,
  },
  barracks: {
    name: "Barracks",
    cost: 400,
    buildTicks: 10 * TICKS_PER_SECOND,
    maxHp: 600,
    width: 2,
    height: 2,
    sight: 4,
    damage: 0,
    against: EVEN,
    range: 0,
    reloadTicks: 0,
  },
  vehicleFactory: {
    name: "Vehicle Factory",
    cost: 1500,
    buildTicks: 25 * TICKS_PER_SECOND,
    maxHp: 1000,
    width: 3,
    height: 3,
    sight: 4,
    damage: 0,
    against: EVEN,
    range: 0,
    reloadTicks: 0,
  },
  turret: {
    name: "Turret",
    cost: 500,
    buildTicks: 12 * TICKS_PER_SECOND,
    maxHp: 400,
    width: 1,
    height: 1,
    sight: 6,
    damage: 15,
    against: EVEN,
    range: 5.5,
    reloadTicks: 20,
  },
  hospital: {
    name: "Hospital",
    cost: 800,
    buildTicks: 15 * TICKS_PER_SECOND,
    maxHp: 700,
    width: 2,
    height: 2,
    sight: 4,
    damage: 0,
    against: EVEN,
    range: 0,
    reloadTicks: 0,
  },
  powerPlant: {
    name: "Power Plant",
    cost: 600,
    buildTicks: 12 * TICKS_PER_SECOND,
    maxHp: 500,
    width: 2,
    height: 2,
    sight: 4,
    damage: 0,
    against: EVEN,
    range: 0,
    reloadTicks: 0,
  },
  wall: {
    name: "Wall",
    cost: 50,
    buildTicks: 1 * TICKS_PER_SECOND,
    maxHp: 300,
    width: 1,
    height: 1,
    // Its own Cell and the Cells touching it: a Wall is no lookout.
    sight: 1,
    damage: 0,
    against: EVEN,
    range: 0,
    reloadTicks: 0,
  },
};

/**
 * Power, by Building kind: what one supplies while it stands and what one
 * draws. A kind in neither list does neither. A Building's health changes
 * nothing here.
 */
export const POWER: {
  readonly supply: Readonly<Partial<Record<BuildingKind, number>>>;
  readonly draw: Readonly<Partial<Record<BuildingKind, number>>>;
} = {
  // Enough from the HQ alone for the first Refinery and a Barracks, so the opening needs no Power Plant.
  supply: { hq: 50, powerPlant: 100 },
  draw: { refinery: 30, barracks: 20, vehicleFactory: 40, turret: 20, hospital: 20 },
};

/** Power a Building of that kind supplies; 0 for a kind that supplies none. Every rule that asks goes through here. */
export function powerSupply(kind: BuildingKind): number {
  return POWER.supply[kind] ?? 0;
}

/** Power a Building of that kind draws; 0 for a kind that draws none. */
export function powerDraw(kind: BuildingKind): number {
  return POWER.draw[kind] ?? 0;
}

export const SHORT_OF_POWER = {
  /**
   * The share of a Tick's work that the HQ's production, a training queue and a Turret's reload get done in a
   * Tick while their Player is short of power: a half, so each takes twice the Ticks. A half adds up exactly,
   * so a Building or Unit is finished on the very Tick twice its time is up.
   */
  workShare: 0.5,
} as const;

/** Health a second a Unit restores in what it Tends, by what the target is; 0 where it cannot help. */
export type TendRates = Readonly<Record<TargetClass, number>>;

/** The Unit kinds that can Tend. A kind not listed here helps nothing. */
export const TEND_RATES: Readonly<Partial<Record<UnitKind, TendRates>>> = {
  medic: { infantry: 8, vehicle: 0, building: 0 },
  mechanic: { infantry: 0, vehicle: 10, building: 15 },
};

/**
 * Health a second a Unit of that kind restores in a target of that class; 0
 * when it cannot help it. Every rule that asks "can it help?" asks here, so a
 * new kind of support Unit is a new line of numbers above.
 */
export function tendRate(kind: UnitKind, target: TargetClass): number {
  return TEND_RATES[kind]?.[target] ?? 0;
}

export const TEND = {
  /** The seek radius: how far an idle support Unit looks for something of its own Player's to help. */
  seekRadius: 6,
  /** The leash: how far a target may move from the line between where it and the Unit were when the Tend began before the Unit gives up on it. */
  leash: 8,
  /** How often an idle support Unit looks: slow enough to be cheap, quick enough to feel willing. */
  seekTicks: Math.ceil(TICKS_PER_SECOND / 2),
  /** The Tend back-off: how long an idle support Unit leaves alone a target it found no way to, before it looks at it again. */
  backOffTicks: 5 * TICKS_PER_SECOND,
  /**
   * Most Cells beside a target a Unit plans a route to before it settles for
   * getting as near as it can. Every Cell round a 3 by 3 Building, the largest
   * there is, so a target with one Cell beside it that can be walked to is
   * reached. Each try that fails costs a search of the ground the Unit can
   * walk, which is why there is a limit at all.
   */
  standTries: 16,
} as const;

/** Named apart from TROOP_CARRIER because another of its numbers is worked out from this one. */
const COLLECT_RADIUS = 2;

/**
 * The farthest from a Troop Carrier, in Cells, that a Unit getting out of it can stand: on the centre of the Cell
 * touching the corner of its own, seen from the far corner of its own Cell, where a Troop Carrier that Unloads on
 * its way may be. One standing on its Cell's centre puts nobody out as far as that.
 * This is geometry, not a balance number to tune: it follows from Units getting out onto the Cells touching the
 * Troop Carrier's own, and changes only if that rule does. It is here because `collectAfterCells` is worked out
 * from it.
 */
const GET_OUT_REACH = Math.hypot(1.5, 1.5);

export const TROOP_CARRIER = {
  /** Most Passengers a Troop Carrier holds. */
  capacity: 5,
  /** How far, in Cells, a Troop Carrier reaches for idle Infantry of its own Player when it is Collecting. */
  collectRadius: COLLECT_RADIUS,
  /**
   * Most steps on foot, Cell to Cell, between a Unit it takes when Collecting and a Cell touching its own.
   * On open ground a Unit within the radius is one step away at most. Three lets it round the corner of a wall or a
   * Building that stands between them, and is too few to get round a river or a long wall.
   */
  collectWalk: 3,
  /**
   * What a Troop Carrier must have driven more than, in Cells in a straight line from where its Drive began to
   * where it stopped, to be Collecting there; a stop must be more than this from anywhere it put Passengers out,
   * too. Its Collecting radius and the farthest a Unit that got out stands from it, together: whichever way it
   * drives more than that from where it put its Passengers out, even straight over one of them, every one is left
   * beyond its reach, so no nudge among them gathers any up again. More than, as a Unit at the radius exactly is taken.
   */
  collectAfterCells: COLLECT_RADIUS + GET_OUT_REACH,
} as const;

/**
 * How many Passengers a Unit of that kind has room for; 0 for a kind that
 * carries nobody. Every rule that asks "can it carry?" asks here.
 */
export function passengerRoom(kind: UnitKind): number {
  return kind === "troopCarrier" ? TROOP_CARRIER.capacity : 0;
}

/** True for a Unit kind that carries Passengers. */
export function isTroopCarrier(kind: UnitKind): boolean {
  return passengerRoom(kind) > 0;
}

/** True for a Unit kind of the Infantry class. */
export function isInfantry(kind: UnitKind): boolean {
  return UNIT_STATS[kind].class === "infantry";
}

export const PLACEMENT = {
  /** Most empty Cells allowed between a new Building and the nearest own Building. */
  maxGap: 3,
} as const;

/** Where a Building kind departs from the rules every Building follows. */
export interface BuildingTraits {
  /** False for a kind that does not keep its Player in the Match: one left with only such Buildings has lost. */
  readonly countsForVictory: boolean;
  /** False for a kind that Units and Turrets never pick as a target by themselves; an attack Command on one still works. */
  readonly drawsFire: boolean;
  /** False for a kind that other Buildings cannot be placed near by counting their gap from it. */
  readonly anchorsPlacement: boolean;
  /** Most empty Cells allowed between a new Building of this kind and the nearest own Building that anchors placement. */
  readonly placementGap: number;
  /** True for a kind placed as a straight line of several, each after the first paid for as it is placed. */
  readonly laidInLines: boolean;
}

/** What holds for every kind not named below. */
const USUAL_TRAITS: BuildingTraits = {
  countsForVictory: true,
  drawsFire: true,
  anchorsPlacement: true,
  placementGap: PLACEMENT.maxGap,
  laidInLines: false,
};

/**
 * The kinds that depart from the usual, each with only what differs. Every
 * rule that asks goes through `buildingTraits`, so a new kind that is, say,
 * no target by itself is a line of numbers here and no list of kinds anywhere.
 */
export const BUILDING_TRAITS: Readonly<Partial<Record<BuildingKind, Partial<BuildingTraits>>>> = {
  // A Wall is only a wall: it wins nothing, an army does not stop to shoot at it, and a line of them
  // cannot carry a base across the Map. It may stand farther out than other Buildings, to close a gap between them.
  wall: { countsForVictory: false, drawsFire: false, anchorsPlacement: false, placementGap: 6, laidInLines: true },
};

/** Each kind's traits worked out once: combat asks for every Building in sight of every Unit, every Tick. */
const TRAITS_OF = new Map<BuildingKind, BuildingTraits>();

/** The traits of a Building kind: the usual ones, with what the table above changes for it. */
export function buildingTraits(kind: BuildingKind): BuildingTraits {
  let traits = TRAITS_OF.get(kind);
  if (!traits) {
    traits = { ...USUAL_TRAITS, ...BUILDING_TRAITS[kind] };
    TRAITS_OF.set(kind, traits);
  }
  return traits;
}

/** True for a kind other Buildings may count their placement gap from. */
export function anchorsPlacement(kind: BuildingKind): boolean {
  return buildingTraits(kind).anchorsPlacement;
}

/** Most empty Cells between a new Building of that kind and the nearest own Building that anchors placement. */
export function placementGap(kind: BuildingKind): number {
  return buildingTraits(kind).placementGap;
}

/** True for a kind one place Command lays as a straight line of several. */
export function laidInLines(kind: BuildingKind): boolean {
  return buildingTraits(kind).laidInLines;
}

export const SELL = {
  /** The share of a Building's cost that comes back as Credits when it is sold; the sum is rounded down. */
  refundShare: 0.5,
} as const;

export const MOVEMENT = {
  /** How many of the nearest free Cells a Unit on an Attack-move looks through for a spot of its own in range, when it stopped on top of another. */
  spotSearchCells: 24,
  /** Speed on rough ground as a share of speed on open ground. */
  roughSpeedMultiplier: 0.5,
} as const;

export const ECONOMY = {
  startingCredits: 2500,
  /** Ore in each Ore Cell when the Match starts. */
  orePerCell: 500,
  /** Ore a Harvester carries when full. */
  harvesterCapacity: 200,
  /** Ore a Harvester digs out of its Cell each Tick. */
  harvestPerTick: 2,
  /** Ticks a Harvester spends at the Refinery emptying a load. */
  unloadTicks: 2 * TICKS_PER_SECOND,
  /** Credits paid for each unit of Ore unloaded. */
  creditsPerOre: 1,
  /** How long a Harvester with nothing to do waits before looking for Ore or a Refinery again. */
  harvestRetryTicks: TICKS_PER_SECOND,
} as const;

/**
 * The most, in Cells, between two Units standing on the centres of Cells that touch, rounded up: a little over the
 * distance cornerwise. The Opponent tells with it whether a Mechanic stopped where it can be at work on its Building.
 */
export const IN_TOUCHING_CELL = 1.5;

/** How hard the Computer Opponent plays. */
export const OPPONENT = {
  /** Units in the first attack wave; each wave after asks for waveGrowth more, up to waveCap. */
  firstWave: 6,
  waveGrowth: 3,
  waveCap: 24,
  /** No wave before this Tick, so the person has time to build before the first attack (4.5 minutes). */
  firstWaveTick: 270 * TICKS_PER_SECOND,
  /** Least time from one wave setting off to the next. */
  waveIntervalTicks: 90 * TICKS_PER_SECOND,
  /** After the build order: most Barracks and Turrets the Opponent adds while Credits allow. */
  mostBarracks: 3,
  mostTurrets: 6,
  /** Harvesters wanted per Refinery, and in all. */
  harvestersPerRefinery: 2,
  mostHarvesters: 5,
  /** Army size (Riflemen, Raiders, Tanks and Rocket Gunners together) the Opponent stops training at. */
  mostArmy: 40,
  /**
   * The share of that army the Opponent keeps as Tanks, and as Rocket Gunners, once its first wave has set off:
   * while it has fewer than this share of its army, a Tank takes the Raider's turn at the Vehicle Factory, and a
   * Rocket Gunner the Rifleman's at the Barracks (it needs a Vehicle Factory standing, like the person's). A
   * wave takes the same share of itself, rounded up, from those waiting at home. With both at 0 it trains
   * neither and plays as it did without them. Kept well under half: a Tank costs as much as nine Riflemen and
   * both are nearly wasted on Infantry, so they stiffen a wave and do not replace it.
   *
   * The Match two Opponents play against each other in the tests is sensitive to these two: with some pairs
   * close to these it does not end at all, because the Ore runs out with fewer Units left at home than a wave
   * asks for, or both Players lose their Harvesters and cannot pay for another. Play that Match again after a
   * change to either; the arsenal tests hold it to a Victory inside its time.
   */
  tankShare: 0.1,
  rocketGunnerShare: 0.2,
  /** Medics kept at the rally point; a loss is trained again. */
  mostMedics: 2,
  /** Mechanics kept for the base; a loss is trained again. */
  mostMechanics: 2,
  /** Troop Carriers kept for the attack waves: one, as a wave takes one at most. */
  mostTroopCarriers: 1,
  /** Longest a wave waits at home for its Infantry to Board; then it leaves with whoever is aboard. */
  boardTicks: 12 * TICKS_PER_SECOND,
  /** Units each training Building keeps queued; a short queue keeps Credits free for the build order. */
  queueDepth: 2,
  /** Ore within this many Cells of an enemy fighter seen lately is unsafe for Harvesters. */
  dangerRadius: 8,
  /** How long a sighting of an enemy fighter keeps ground unsafe. */
  dangerTicks: 60 * TICKS_PER_SECOND,
  /**
   * How much ground round the last sighting of an enemy fighter must be Visible for it to count as fallen, in Cells
   * each way: as far as the fastest Unit gets between two thinks, so wherever it could have got to is in sight.
   * Wider, and a scout shot beside a lone Rifleman, who sees five Cells, would not count.
   */
  goneRadius: 2,
  /** Once the enemy base is found, the scout explores everything this many Cells from the HQ, looking for Ore. */
  homeExploreRadius: 28,
  /**
   * The Leave-alone time: how long the Opponent keeps a support Unit off a target that Unit found no way to. Long,
   * as ways open rarely (a Building sold or lost), and each try walks the Unit off and back.
   */
  leaveAloneTicks: 60 * TICKS_PER_SECOND,
  /**
   * How near its Building, in Cells from the nearest point of the footprint, a Mechanic standing still counts as
   * at work on it: in a Cell touching it, as a Tend needs, and the centre of one touching it cornerwise is this
   * near. One farther off has stopped on the way.
   */
  mechanicAtWorkCells: IN_TOUCHING_CELL,
  /**
   * How far from the rally point, in Cells, a Medic may stand before it is sent back: half the seek radius, so
   * the Units that come home and stop round the rally point are still within its seek radius.
   */
  medicStrayCells: TEND.seekRadius / 2,
  /** How near where it last stopped, in Cells, a Medic sent back counts as not having left since: it is not sent again into the same crowd. */
  medicSamePlaceCells: 0.5,
  /**
   * How long a strayed Medic must have had nothing else to do, with a hurt Unit standing still near it, before
   * the Opponent takes it that the Medic cannot get there and starts that Unit's Leave-alone time. Several times
   * how often an idle Medic looks for work, so one that can get there has set off well before, whichever Tick
   * its last Heal ended on and however the Opponent's thinks fall between its looks.
   */
  medicGiveUpTicks: 8 * TEND.seekTicks,
  /**
   * How near its Parking Cell, in Cells, a Troop Carrier that stopped on its first Drive there counts as parked:
   * other Units may stand on the Cell itself, and this near is as good.
   */
  parkedWithinCells: 3,
  /**
   * How near its Parking Cell, in Cells, a Troop Carrier that found no way onto it still counts as parked where it
   * stopped: about as far as the rally point is, so the Infantry who Board it have a short walk and it is still at home.
   */
  parkedNoWayCells: 8,
  /** How long a Troop Carrier that stopped farther from its Parking Cell than that waits before it is sent there again. */
  parkAgainTicks: 30 * TICKS_PER_SECOND,
  /** How many Cells of walking a route through a Wall counts as, so a route through one Wall is taken before one through two. */
  wallSteps: 4,
  /**
   * How many times a wave Unit must have ended short of the goal it was sent at before the Opponent doubts the
   * way it remembers and trusts only ground in sight: twice, once on its Attack-move and once sent at the goal
   * itself, so a Unit held up once by the crowd at a gap breaks no Wall.
   */
  wallDoubtStands: 2,
} as const;

export const TRAINING = {
  /** Most Units one Building can have queued, the one in training included. */
  queueSize: 5,
} as const;
