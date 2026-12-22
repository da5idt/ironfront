import {
  type BuildingKind,
  type BuildingView,
  ECONOMY,
  type EntityId,
  type PlayerId,
  type PlayerView,
  type ShotView,
  TICKS_PER_SECOND,
  isInfantry,
  UNIT_STATS,
  type UnitKind,
  type UnitView,
  type Vec,
  type Visibility,
} from "../sim";
import { buildUpProgress, type PlacedAt, risingBuildings } from "./art/buildUp";
import { FACINGS, TURRET_REST_FACING } from "./art/buildingArt";
import {
  AFTER_BLAST_GAP_SECONDS,
  EFFECT_SECONDS,
  flightSeconds,
  type EffectKind,
  MARK_SECONDS,
  type MarkKind,
  MAX_EFFECTS,
  MAX_MARKS,
  MOST_AFTER_BLASTS,
  type Weapon,
} from "./art/effectArt";
import { hash2 } from "./art/hash";
import { ART_CELL_PX } from "./art/terrainArt";
import { HARVESTER_LOADS, hasTurret, STEP_CELLS, STEP_PHASES, unitFrame } from "./art/unitArt";

// The presentation module (ADR 0003): what the client shows that the
// Simulation knows nothing about, such as which way a Unit faces and where a
// Turret aims, the flashes and blasts of a fight and the wrecks it leaves.
// Pure: it takes the last presentation and the new Player view
// and gives the next presentation plus what just happened, for sounds and
// effects. It reads only the Player view, so Fog of War holds for free, and
// it never changes the Match (ADR 0002).
//
// Three things the person hears about are not events here, on purpose (see
// ADR 0003): "Not enough Credits" comes from a press on a button, which is
// input and in no view; Victory and defeat come from the Match status, which
// main.ts already reads every Tick. Both are raised where they happen.

/** Steps of the 16 facings a Unit turns in one Tick: half a turn takes a fifth of a second. */
export const UNIT_TURN_PER_TICK = 2;
/** A Turret's gun is heavier: half a turn takes two fifths of a second. */
export const TURRET_TURN_PER_TICK = 1;

/**
 * How near one of its Player's Buildings a Unit must be, in Cells from the
 * footprint, to count as among them. About a Turret's range: Units this
 * close are defending or working among the Buildings, and whoever shoots
 * them can shoot the Buildings next. Farther out it is a fight on the Map,
 * and saying the Buildings are taking fire would be a false alarm.
 */
export const NEAR_BUILDINGS_CELLS = 5;

/** How one Unit in the view is shown. Kind, owner, place and health are kept so a later view can tell what vanished or was hit, and where. */
export interface UnitLook {
  readonly kind: UnitKind;
  readonly owner: PlayerId;
  readonly x: number;
  readonly y: number;
  readonly hp: number;
  /** Which of the FACINGS it shows: 0 east, then clockwise on screen. */
  readonly facing: number;
  /** The facing it is turning to. */
  readonly wanted: number;
  /**
   * Which of the FACINGS its gun points: the way it faces, but for a kind
   * with a turret, which turns to what it fires at while the hull keeps the
   * way it drives, and comes back in line once it drives on without firing.
   */
  readonly aim: number;
  readonly moving: boolean;
  /** Cells covered since it last stood still; drives walk steps and turning wheels. */
  readonly walked: number;
  /** A Harvester's load, from 0 (empty) to HARVESTER_LOADS - 1 (full); 0 for other Units. */
  readonly load: number;
  /** Which frame of the Unit's sprite shows: a step on foot, a Vehicle's wheels, a Harvester's load. */
  readonly frame: number;
}

/** A Passenger of the Player's own: its kind, and the Troop Carrier it is in. */
export interface PassengerLook {
  readonly kind: UnitKind;
  readonly carrier: EntityId;
}

/** Where a Turret's gun points. Only Turrets that have fired are noted; the rest sit at TURRET_REST_FACING. */
export interface TurretLook {
  readonly facing: number;
  readonly wanted: number;
}

/**
 * Something short-lived drawn over the Map: a muzzle flash, a tracer, an
 * impact, an explosion, a Rifleman falling, or a round of a Heal or a Repair. It shows from Tick `start`
 * (which may be a few Ticks ahead, for blasts that follow one another) until
 * Tick `end`; its lifetime in seconds is in EFFECT_SECONDS.
 */
export interface Effect {
  readonly kind: EffectKind;
  /** Where it is: the shooter for a muzzle flash and a tracer's start, else the middle of the effect. */
  readonly at: Vec;
  /** Where a tracer ends; the same as `at` for everything else. */
  readonly to: Vec;
  /** The gun, for a muzzle flash, tracer or impact; null otherwise, and for an impact from out of sight. */
  readonly weapon: Weapon | null;
  /** Which of the FACINGS a shot left along, or the Unit faced as it fell. */
  readonly facing: number;
  /** Whose Rifleman is falling; unused by the other kinds. */
  readonly owner: PlayerId;
  readonly start: number;
  readonly end: number;
}

/** What a death leaves on the ground for a while: a Vehicle's wreck, a fallen Infantry Unit, a Building's rubble. */
export interface Mark {
  readonly kind: MarkKind;
  /** Its middle. */
  readonly at: Vec;
  /** Which Unit it was; null for rubble. */
  readonly unit: UnitKind | null;
  readonly owner: PlayerId;
  /** The way the Unit faced when it died. */
  readonly facing: number;
  /** The Building's footprint in Cells; 0 for a Unit's mark. */
  readonly width: number;
  readonly height: number;
  readonly start: number;
  /** The Tick it is gone by; it fades out over the last MARK_FADE_SECONDS before. */
  readonly end: number;
}

export interface Presentation {
  readonly playerId: PlayerId;
  readonly tick: number;
  /** Every Unit in the last view. */
  readonly units: ReadonlyMap<EntityId, UnitLook>;
  /** Every Passenger the last view listed inside the Player's own Troop Carriers, to tell the next view who was lost with one. */
  readonly passengers: ReadonlyMap<EntityId, PassengerLook>;
  readonly turrets: ReadonlyMap<EntityId, TurretLook>;
  /** Every Building in the last view, remembered ones too, so the next view can tell what was placed, hit or destroyed. */
  readonly buildings: ReadonlyMap<EntityId, BuildingView>;
  /** The last view's Fog of War, to tell a Building going up in sight from one coming into sight. */
  readonly visibility: readonly Visibility[];
  /** Whether the HQ's Building was finished and waiting in the last view. */
  readonly ready: boolean;
  /** Whether the Player was short of power in the last view. */
  readonly shortOfPower: boolean;
  /** Oldest first, never more than MAX_EFFECTS. */
  readonly effects: readonly Effect[];
  /** Oldest first, never more than MAX_MARKS. */
  readonly marks: readonly Mark[];
  /** Which of the Player's own Buildings are newly placed and still rising, and since which Tick. */
  readonly placedAt: PlacedAt;
  /** For each Unit or Building with a round of the heal or repair effect playing: the Tick that round ends. */
  readonly tended: ReadonlyMap<EntityId, number>;
}

/** What happened in the Tick just shown, for sounds and alerts (sfx/eventCues.ts maps them) and effects. */
export type PresentationEvent =
  | {
      readonly kind: "shotFired";
      readonly weapon: Weapon;
      /** The Unit or Turret that fired, or null when it is no longer in the view (it died in the same Tick). */
      readonly shooter: EntityId | null;
      readonly from: Vec;
      readonly to: Vec;
      /** Whether the Cell it lands in is Visible, so its impact is shown and heard; false for a shot into Fog of War. */
      readonly landsInSight: boolean;
    }
  /** A shot from out of sight landing where the Player can see. */
  | { readonly kind: "impact"; readonly at: Vec }
  /**
   * A Unit that was in the view is gone from a Cell the Player still sees, or
   * was the Player's own: it died. `vehicle` is false for Infantry. One of the
   * Player's own Passengers lost with its Troop Carrier died too, `at` the
   * Troop Carrier's place.
   */
  | {
      readonly kind: "unitDied";
      readonly unit: UnitKind;
      readonly vehicle: boolean;
      readonly owner: PlayerId;
      readonly at: Vec;
    }
  /** A Unit got into a Troop Carrier: the Player's own, or the other Player's seen doing it. `at` is where it stood. */
  | { readonly kind: "unitBoarded"; readonly unit: UnitKind; readonly owner: PlayerId; readonly at: Vec }
  /** A Unit got out of a Troop Carrier, under the same rule. `at` is where it got out onto. */
  | { readonly kind: "unitUnloaded"; readonly unit: UnitKind; readonly owner: PlayerId; readonly at: Vec }
  /**
   * A new round of work on a Unit or Building gaining health from a Tend: a
   * Heal for Infantry, a Repair for a Vehicle or a Building. One for each round
   * of the effect, not one a Tick. `at` is the Unit's place or the Building's centre.
   */
  | { readonly kind: "tended"; readonly work: "heal" | "repair"; readonly at: Vec }
  /** A Building that stood in sight is gone; `at` is its centre. */
  | {
      readonly kind: "buildingDestroyed";
      readonly building: BuildingKind;
      readonly owner: PlayerId;
      readonly at: Vec;
    }
  /**
   * A Building that stood in sight was sold by its Player; `at` is its centre.
   * It is not a loss: no "under attack" comes with it.
   */
  | { readonly kind: "buildingSold"; readonly building: BuildingKind; readonly owner: PlayerId; readonly at: Vec }
  /** A Building went down: the Player's own, or the other Player's where this one was looking. */
  | { readonly kind: "buildingPlaced"; readonly building: BuildingKind; readonly owner: PlayerId; readonly at: Vec }
  /** The Player's HQ has finished its Building, which now waits to be placed. */
  | { readonly kind: "buildingReady" }
  /** The Player has gone from enough power to short of power. Once on the change, not while it stays short. */
  | { readonly kind: "powerShort" }
  /** One of the Player's own training Buildings (Barracks, Vehicle Factory, Hospital) has trained a Unit. */
  | { readonly kind: "unitTrained"; readonly unit: UnitKind }
  /**
   * One of the Player's own Units or Buildings was hit or lost this Tick; at
   * most one a Tick, and of several hits the one that most concerns the Player's
   * Buildings: a Building before a Unit, a Unit near the Buildings before one out on the Map.
   */
  | {
      readonly kind: "underAttack";
      readonly hit: "building" | "unit";
      readonly at: Vec;
      /** True for a Building, and for a Unit within NEAR_BUILDINGS_CELLS of one of the Player's Buildings. */
      readonly nearOwnBuildings: boolean;
    };

export type { Weapon } from "./art/effectArt";

/** How each kind's shots look and sound; null for a kind that is unarmed. */
const UNIT_WEAPON: Readonly<Record<UnitKind, Weapon | null>> = {
  rifleman: "rifle",
  medic: null,
  mechanic: null,
  raider: "raiderGun",
  harvester: null,
  // A light gun on a Vehicle's mount: it shares the Raider's flash and sound rather than getting a third small-arms look.
  troopCarrier: "raiderGun",
  tank: "tankCannon",
  rocketGunner: "rocketLauncher",
};

export interface Presented {
  readonly state: Presentation;
  readonly events: readonly PresentationEvent[];
}

/** Which of the FACINGS points along dx, dy (y grows down the screen). */
export function facingToward(dx: number, dy: number): number {
  const steps = Math.round((Math.atan2(dy, dx) / (Math.PI * 2)) * FACINGS);
  return ((steps % FACINGS) + FACINGS) % FACINGS;
}

/** Which of the FACINGS a Turret's gun shows. */
export function turretFacing(state: Presentation, id: EntityId): number {
  return state.turrets.get(id)?.facing ?? TURRET_REST_FACING;
}

/** `facing` turned toward `wanted` the short way round, by at most `steps`. */
function turned(facing: number, wanted: number, steps: number): number {
  const half = FACINGS / 2;
  // The difference in -8..7, so the turn goes the short way.
  const diff = ((wanted - facing + FACINGS + half) % FACINGS) - half;
  const step = Math.max(-steps, Math.min(steps, diff));
  return (facing + step + FACINGS) % FACINGS;
}

/** A Unit seen for the first time faces a way of its own, so a group does not stand in formation. */
function firstFacing(id: EntityId): number {
  return (id * 5) % FACINGS;
}

/** How full a Harvester shows: empty only when it carries nothing, full only when it can carry no more. */
function loadOf(u: UnitView): number {
  if (u.cargo <= 0) return 0;
  if (u.cargo >= ECONOMY.harvesterCapacity) return HARVESTER_LOADS - 1;
  return Math.min(HARVESTER_LOADS - 2, 1 + Math.floor((u.cargo / ECONOMY.harvesterCapacity) * (HARVESTER_LOADS - 2)));
}

/** `aim` is where its shot of this Tick went, if it fired. */
function unitLook(prev: UnitLook | undefined, u: UnitView, aim: Vec | undefined): UnitLook {
  const dx = u.x - u.prevX;
  const dy = u.y - u.prevY;
  const step = Math.hypot(dx, dy);
  const moving = step > 1e-6;
  const was = prev?.facing ?? firstFacing(u.id);
  let facing: number;
  let wanted: number;
  const turret = hasTurret(u.kind);
  if (aim && !turret) {
    // A shot leaves along the barrel, so the Unit is already round when it shows.
    wanted = facingToward(aim.x - u.x, aim.y - u.y);
    facing = wanted;
  } else {
    wanted = moving ? facingToward(dx, dy) : (prev?.wanted ?? was);
    facing = prev ? turned(was, wanted, UNIT_TURN_PER_TICK) : wanted;
  }
  const walked = moving ? (prev?.walked ?? 0) + step : 0;
  const load = loadOf(u);
  const phase = moving ? Math.floor(walked / STEP_CELLS) % STEP_PHASES : null;
  let gun = facing;
  if (turret) {
    // A shot leaves along the barrel, so the turret is already round when it shows. Standing, it stays on its last target.
    if (aim) gun = facingToward(aim.x - u.x, aim.y - u.y);
    else if (prev) gun = moving ? turned(prev.aim, facing, TURRET_TURN_PER_TICK) : prev.aim;
  }
  return { kind: u.kind, owner: u.owner, x: u.x, y: u.y, hp: u.hp, facing, wanted, aim: gun, moving, walked, load, frame: unitFrame(u.kind, phase, load) };
}

const samePlace = (ax: number, ay: number, bx: number, by: number) => Math.abs(ax - bx) < 1e-6 && Math.abs(ay - by) < 1e-6;

/**
 * The next presentation, given the last one (null at the start) and the new
 * Player view. Call it once for every Tick's view; the Tick is the view's.
 */
export function present(prev: Presentation | null, view: PlayerView): Presented {
  // A new Match (Ticks start again) or another Player's view: nothing carries over.
  const last = prev !== null && prev.playerId === view.playerId && view.tick >= prev.tick ? prev : null;
  // The same Tick again (the view was only refreshed after a Command): nothing has moved on.
  if (last && last.tick === view.tick) return { state: last, events: [] };

  const { tick } = view;
  const me = view.playerId;
  const events: PresentationEvent[] = [];
  const effects = last ? last.effects.filter((e) => e.end > tick) : [];
  const marks = last ? last.marks.filter((m) => m.end > tick) : [];
  const visibleAt = (x: number, y: number) => visibleIn(view.map, x, y);
  /** True when every Cell within `reach` (under a Cell) of the place is Visible. */
  const visibleAround = (x: number, y: number, reach: number) =>
    visibleAt(x, y) &&
    visibleAt(x - reach, y - reach) &&
    visibleAt(x + reach, y - reach) &&
    visibleAt(x - reach, y + reach) &&
    visibleAt(x + reach, y + reach);
  const effect = (kind: EffectKind, at: Vec, more: Partial<Effect> = {}): void => {
    const start = more.start ?? tick;
    effects.push({ kind, at, to: at, weapon: null, facing: 0, owner: me, ...more, start, end: more.end ?? start + ticksOf(EFFECT_SECONDS[kind]) });
  };
  const mark = (kind: MarkKind, at: Vec, more: Partial<Mark>): void => {
    marks.push({ kind, at, unit: null, owner: me, facing: 0, width: 0, height: 0, ...more, start: tick, end: tick + ticksOf(MARK_SECONDS[kind]) });
  };

  const unitAims = new Map<EntityId, Vec>();
  const turretAims = new Map<EntityId, Vec>();
  for (const s of view.shots) {
    const from = { x: s.fromX, y: s.fromY };
    const to = { x: s.toX, y: s.toY };
    // The view folds a shot from out of sight onto its landing point.
    if (samePlace(from.x, from.y, to.x, to.y)) {
      events.push({ kind: "impact", at: to });
      effect("impact", to);
      continue;
    }
    const shooter = shooterOf(view, last, s);
    if (shooter.unit !== null) unitAims.set(shooter.unit, to);
    if (shooter.turret !== null) turretAims.set(shooter.turret, to);
    const { weapon } = shooter;
    // The view shows a shot into Fog of War whole, but what it hit there is not this Player's to see or hear.
    const landsInSight = visibleAt(to.x, to.y);
    events.push({ kind: "shotFired", weapon, shooter: shooter.unit ?? shooter.turret, from, to, landsInSight });
    const facing = facingToward(to.x - from.x, to.y - from.y);
    effect("muzzle", from, { weapon, facing });
    // A rocket is in the air for longer than a bullet, and its burst waits for it.
    const lands = tick + ticksOf(flightSeconds(weapon));
    effect("tracer", from, { to, weapon, facing, end: lands });
    if (landsInSight) effect("impact", to, { weapon, start: lands });
  }

  const units = new Map<EntityId, UnitLook>();
  /** The Player's own Passengers: the view lists nobody inside the other Player's Units. */
  const passengers = new Map<EntityId, PassengerLook>();
  for (const u of view.units) {
    units.set(u.id, unitLook(last?.units.get(u.id), u, unitAims.get(u.id)));
    for (const p of u.passengers ?? []) passengers.set(p.id, { kind: p.kind, carrier: u.id });
  }

  // The view names a target on every Tick it gains health. One round of the effect plays out before the
  // next begins, however many Ticks and Units the work takes, so steady work is a calm pulse and not a pile.
  const tended = new Map<EntityId, number>();
  for (const [id, end] of last?.tended ?? []) if (end > tick) tended.set(id, end);
  for (const t of view.tends) {
    if (tended.has(t.targetId)) continue;
    const unit = view.units.find((u) => u.id === t.targetId);
    const building = unit ? undefined : view.buildings.find((b) => b.id === t.targetId);
    if (!unit && !building) continue;
    const work = unit && isInfantry(unit.kind) ? "heal" : "repair";
    const at = { x: t.x, y: t.y };
    // Sparks fly from a new spot each round: anywhere on a Building's footprint short of its edge, or about a Vehicle's hull.
    const reachX = building ? building.width / 2 - SPARK_EDGE_CELLS : SPARK_HULL_CELLS;
    const reachY = building ? building.height / 2 - SPARK_EDGE_CELLS : SPARK_HULL_CELLS;
    const spot =
      work === "heal"
        ? at
        : { x: at.x + (hash2(t.targetId, tick, 31) * 2 - 1) * reachX, y: at.y + (hash2(t.targetId, tick, 32) * 2 - 1) * reachY };
    effect(work, spot);
    tended.set(t.targetId, tick + ticksOf(EFFECT_SECONDS[work]));
    events.push({ kind: "tended", work, at });
  }

  const turrets = new Map<EntityId, TurretLook>();
  for (const b of view.buildings) {
    if (b.kind !== "turret") continue;
    const before = last?.turrets.get(b.id);
    const aim = turretAims.get(b.id);
    if (!before && !aim) continue;
    const wanted = aim ? facingToward(aim.x - (b.x + b.width / 2), aim.y - (b.y + b.height / 2)) : before!.wanted;
    turrets.set(b.id, { facing: turned(before?.facing ?? TURRET_REST_FACING, wanted, TURRET_TURN_PER_TICK), wanted });
  }

  const buildings = new Map<EntityId, BuildingView>();
  for (const b of view.buildings) buildings.set(b.id, b);

  if (last) {
    type Attack = Extract<PresentationEvent, { kind: "underAttack" }>;
    let attack = null as Attack | null;
    /** 2 for a Building, 1 for a Unit near the Player's Buildings, 0 for a Unit elsewhere. */
    const concern = (a: Attack) => (a.hit === "building" ? 2 : a.nearOwnBuildings ? 1 : 0);
    const hitBuilding = (at: Vec): void => {
      if (attack?.hit !== "building") attack = { kind: "underAttack", hit: "building", at, nearOwnBuildings: true };
    };
    const hitUnit = (at: Vec): void => {
      // Nothing a Unit's hit could add once the Buildings are known to be under attack.
      if (attack && concern(attack) >= 1) return;
      const nearOwnBuildings = nearOwnBuilding(last.buildings, me, at);
      if (!attack || nearOwnBuildings) attack = { kind: "underAttack", hit: "unit", at, nearOwnBuildings };
    };

    // Units getting in and out, as the view tells them: the Player's own, and the other Player's seen doing it.
    const boarded = new Set<EntityId>();
    /** Where each Unit that got out stepped onto the Map. */
    const unloaded = new Map<EntityId, Vec>();
    for (const e of view.passengerEvents) {
      const at = { x: e.x, y: e.y };
      if (e.type === "board") boarded.add(e.unitId);
      else unloaded.set(e.unitId, at);
      events.push({ kind: e.type === "board" ? "unitBoarded" : "unitUnloaded", unit: e.kind, owner: e.owner, at });
    }

    /** A Unit that died on the Map: told, seen to fall or blow up, and marked on the ground. */
    const diedOnMap = (unit: UnitKind, owner: PlayerId, at: Vec, facing: number): void => {
      const vehicle = UNIT_STATS[unit].class === "vehicle";
      events.push({ kind: "unitDied", unit, vehicle, owner, at });
      if (vehicle) effect("smallExplosion", at);
      else effect("fall", at, { owner, facing });
      mark(vehicle ? "wreck" : "body", at, { unit, owner, facing });
      if (owner === me) hitUnit(at);
    };

    // The Simulation takes a Unit off the Map only when it dies or becomes a Passenger, so one missing from
    // the view died, got into a Troop Carrier or is out of sight. The Player's own are always in the view,
    // on the Map or listed inside their Troop Carrier: missing from both is dead, wherever it was.
    // The other Player's died only if this Player still sees everywhere it could be by now: where it
    // stood and one Tick's travel round it, and was not seen getting in. Otherwise it may just have gone
    // out of sight, and a death there is not this Player's to know (Fog of War).
    for (const [id, was] of last.units) {
      // Got in and is already lost with its Troop Carrier, or out again: the lists below tell of it.
      if (units.has(id) || passengers.has(id) || boarded.has(id)) continue;
      const own = was.owner === me;
      if (!own && !visibleAround(was.x, was.y, UNIT_STATS[was.kind].speed / TICKS_PER_SECOND)) continue;
      diedOnMap(was.kind, was.owner, { x: was.x, y: was.y }, was.facing);
    }
    // A Passenger of the Player's own that is neither inside nor out any more was lost with its Troop Carrier,
    // whether it was inside in the last view or got in and was lost within this one Tick. Nobody is seen to
    // fall and no mark is left: the Troop Carrier's own blast and wreck are there.
    const lostInside = (id: EntityId, kind: UnitKind, at: Vec): void => {
      if (units.has(id) || passengers.has(id)) return;
      events.push({ kind: "unitDied", unit: kind, vehicle: false, owner: me, at });
      hitUnit(at);
    };
    for (const [id, was] of last.passengers) {
      if (units.has(id) || passengers.has(id)) continue;
      // Out before it died (by a Command since the last view): it fell on the Map, where it had stepped out.
      const out = unloaded.get(id);
      const carrier = last.units.get(was.carrier);
      if (out) diedOnMap(was.kind, me, out, firstFacing(id));
      // The Troop Carrier was in the last view with it, so its place is known.
      else if (carrier) lostInside(id, was.kind, { x: carrier.x, y: carrier.y });
    }
    for (const e of view.passengerEvents) {
      if (e.type === "board" && e.owner === me && !last.passengers.has(e.unitId)) lostInside(e.unitId, e.kind, { x: e.x, y: e.y });
    }
    for (const [id, u] of units) {
      const was = last.units.get(id);
      if (was && u.owner === me && u.hp < was.hp) hitUnit({ x: u.x, y: u.y });
    }

    // A Building that was there (not just remembered) and is in the view no longer was destroyed in
    // sight: one destroyed out of sight stays in the view as remembered until the Player looks again,
    // and then it is only found gone.
    const sold = new Set(view.sales.map((s) => s.buildingId));
    for (const [id, was] of last.buildings) {
      const now = buildings.get(id);
      const at = centreOf(was);
      if (now) {
        if (was.owner === me && now.hp < was.hp) hitBuilding(at);
        continue;
      }
      if (was.remembered) continue;
      if (sold.has(id)) {
        // Its Player gave it up: dust over each Cell it stood on, and nothing that looks or counts as a loss.
        events.push({ kind: "buildingSold", building: was.kind, owner: was.owner, at });
        for (let dy = 0; dy < was.height; dy++) {
          for (let dx = 0; dx < was.width; dx++) effect("sold", { x: was.x + dx + 0.5, y: was.y + dy + 0.5 });
        }
        continue;
      }
      events.push({ kind: "buildingDestroyed", building: was.kind, owner: was.owner, at });
      effect("bigExplosion", at);
      // Smaller blasts walk across the footprint after the big one, so a large Building goes up in stages.
      const after = Math.min(MOST_AFTER_BLASTS, was.width * was.height);
      for (let i = 0; i < after; i++) {
        effect(
          "smallExplosion",
          {
            x: was.x + 0.3 + hash2(id, i, 21) * (was.width - 0.6),
            y: was.y + 0.3 + hash2(id, i, 22) * (was.height - 0.6),
          },
          { start: tick + ticksOf(AFTER_BLAST_GAP_SECONDS * (i + 1)) },
        );
      }
      mark("rubble", at, { owner: was.owner, width: was.width, height: was.height });
      if (was.owner === me) hitBuilding(at);
    }
    if (attack) events.push(attack);

    for (const b of view.buildings) {
      if (b.remembered || last.buildings.has(b.id)) continue;
      // The other Player's Building is new only if this Player was already looking at the ground it
      // stands on; otherwise it has stood there a while and has just come into sight.
      if (b.owner !== me && !wasVisible(last, view, b)) continue;
      events.push({ kind: "buildingPlaced", building: b.kind, owner: b.owner, at: centreOf(b) });
    }

    if (view.production?.ready && !last.ready) events.push({ kind: "buildingReady" });
    if (view.power.short && !last.shortOfPower) events.push({ kind: "powerShort" });

    // A new Unit of the Player's own was trained if a training Building had its kind at the head of
    // its queue, done or a Tick from done, and has since started afresh. (The Harvester that comes with a
    // Refinery was not.) The queue's length says nothing: a Command between two Ticks can add to it or take from it.
    const usedTrainers = new Set<EntityId>();
    for (const u of view.units) {
      // One that has just got out of a Troop Carrier is new to the Map and was trained long ago.
      if (u.owner !== me || last.units.has(u.id) || unloaded.has(u.id)) continue;
      for (const [id, was] of last.buildings) {
        const training = was.owner === me ? was.training : null;
        if (!training || training.queue[0] !== u.kind || usedTrainers.has(id)) continue;
        // A whisker short of 1, as progress is a fraction of whole Ticks and the sum may round down.
        if (training.progress + 1 / UNIT_STATS[u.kind].trainTicks < 1 - 1e-9) continue;
        const now = buildings.get(id)?.training;
        if (now && now.progress >= training.progress) continue;
        usedTrainers.add(id);
        events.push({ kind: "unitTrained", unit: u.kind });
        break;
      }
    }
  }

  return {
    state: {
      playerId: me,
      tick,
      units,
      passengers,
      turrets,
      buildings,
      visibility: view.map.visibility,
      ready: view.production?.ready ?? false,
      shortOfPower: view.power.short,
      // The oldest make room: in a fight too big to show whole, the newest flashes are the ones to see.
      effects: effects.length > MAX_EFFECTS ? effects.slice(-MAX_EFFECTS) : effects,
      marks: marks.length > MAX_MARKS ? marks.slice(-MAX_MARKS) : marks,
      placedAt: risingBuildings(last, view),
      tended,
    },
    events,
  };
}

/** How far inside a Building's footprint the sparks of a Repair stay, so none fly from the ground beside it. */
const SPARK_EDGE_CELLS = 0.35;
/** How far from a Vehicle's middle they fly from: on the hull. */
const SPARK_HULL_CELLS = 0.2;

/** How finely a tracer's line is checked against Fog of War, in Cells: one art pixel, as fine as it is drawn. */
const SIGHT_STEP_CELLS = 1 / ART_CELL_PX;

type FogMap = Pick<PlayerView["map"], "width" | "height" | "visibility">;

/** Whether the Cell holding a place is Visible; off the Map nothing is. */
function visibleIn(map: FogMap, x: number, y: number): boolean {
  const cx = Math.floor(x);
  const cy = Math.floor(y);
  return cx >= 0 && cy >= 0 && cx < map.width && cy < map.height && map.visibility[cy * map.width + cx] === "visible";
}

/**
 * How much of an effect shows under the Fog of War of the moment it is drawn:
 * 0 none, 1 all of it. An effect is made only for what the view showed, but
 * it plays on for a while, and the Cell may have gone out of sight since (the
 * Unit that saw it died or moved on): what happens there now is no longer the
 * Player's to see. A tracer shows from the barrel up to the first Cell that
 * is not Visible, and the number is that share of its flight.
 */
export function effectInSight(e: Effect, map: FogMap): number {
  if (!visibleIn(map, e.at.x, e.at.y)) return 0;
  if (e.kind !== "tracer") return 1;
  const dx = e.to.x - e.at.x;
  const dy = e.to.y - e.at.y;
  const length = Math.hypot(dx, dy);
  const steps = Math.ceil(length / SIGHT_STEP_CELLS);
  for (let i = 1; i <= steps; i++) {
    if (!visibleIn(map, e.at.x + (dx * i) / steps, e.at.y + (dy * i) / steps)) return (i - 1) / steps;
  }
  return 1;
}

const ticksOf = (seconds: number) => Math.round(seconds * TICKS_PER_SECOND);

const centreOf = (b: BuildingView): Vec => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });

/** True when the place is within NEAR_BUILDINGS_CELLS of the footprint of one of `me`'s Buildings. */
function nearOwnBuilding(buildings: ReadonlyMap<EntityId, BuildingView>, me: PlayerId, at: Vec): boolean {
  for (const b of buildings.values()) {
    if (b.owner !== me) continue;
    const dx = Math.max(b.x - at.x, 0, at.x - (b.x + b.width));
    const dy = Math.max(b.y - at.y, 0, at.y - (b.y + b.height));
    if (Math.hypot(dx, dy) <= NEAR_BUILDINGS_CELLS) return true;
  }
  return false;
}

/** True when any Cell of the Building's footprint was Visible in the last view. */
function wasVisible(last: Presentation, view: PlayerView, b: BuildingView): boolean {
  const fog = { width: view.map.width, height: view.map.height, visibility: last.visibility };
  for (let dy = 0; dy < b.height; dy++) {
    for (let dx = 0; dx < b.width; dx++) {
      if (visibleIn(fog, b.x + dx, b.y + dy)) return true;
    }
  }
  return false;
}

/**
 * How far a Building has risen from the ground at `tick` (which may be
 * between Ticks): 0 just placed, 1 standing.
 */
export function buildingRise(state: Presentation, b: BuildingView, tick: number): number {
  if (b.remembered) return 1;
  // Placed since the last Tick was shown (the view is refreshed at once after the Command): it has yet to start rising.
  if (b.owner === state.playerId && !state.buildings.has(b.id)) return 0;
  return buildUpProgress(state.placedAt, b.id, tick);
}

/**
 * Who fired a shot: the Simulation's shots do not say, but a shot starts
 * where its shooter stood, so the place names it.
 */
function shooterOf(
  view: PlayerView,
  last: Presentation | null,
  s: ShotView,
): { unit: EntityId | null; turret: EntityId | null; weapon: Weapon } {
  for (const b of view.buildings) {
    if (b.kind === "turret" && !b.remembered && samePlace(b.x + b.width / 2, b.y + b.height / 2, s.fromX, s.fromY)) {
      return { unit: null, turret: b.id, weapon: "turretCannon" };
    }
  }
  for (const u of view.units) {
    const weapon = UNIT_WEAPON[u.kind];
    // A Unit may fire and then walk on in the same Tick, so where it was counts too.
    if (weapon && (samePlace(u.x, u.y, s.fromX, s.fromY) || samePlace(u.prevX, u.prevY, s.fromX, s.fromY))) {
      return { unit: u.id, turret: null, weapon };
    }
  }
  // Gone from the view: it fired and died in the same Tick. The last presentation still knows what stood there.
  for (const u of last?.units.values() ?? []) {
    const weapon = UNIT_WEAPON[u.kind];
    if (weapon && samePlace(u.x, u.y, s.fromX, s.fromY)) return { unit: null, turret: null, weapon };
  }
  // Only a Turret is left: Buildings do not move, and a destroyed one is out of the view.
  return { unit: null, turret: null, weapon: "turretCannon" };
}
