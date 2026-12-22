import type { PlayerFog } from "./fog";
import type { HarvestOrder } from "./harvest";
import type { MovePlan } from "./movement";
import type { Rng } from "./rng";
import { startHarvesting } from "./harvest";
import type { Boarding } from "./passengers";
import type { Tending } from "./tend";
import { BUILDING_STATS, UNIT_STATS } from "./tuning";
import type { BuildingKind, CellPos, EntityId, PlayerId, Terrain, UnitKind, Vec } from "./types";
import { isPassableTerrain } from "./types";

// Internal state of a Match. Only code inside src/sim may touch it; everything
// outside reads a PlayerView (view.ts). Tests use the public seam in index.ts.

/**
 * How the Drive a move or an Attack-move belongs to began, which is what
 * decides whether a Troop Carrier is Collecting where it ends (passengers.ts).
 * Both orders must carry one, so no new way of setting a Unit off can leave
 * it out; `driveStart` in movement.ts makes it. A Unit sent on again while it
 * is on either order keeps the one it has, so it tells of the whole Drive
 * since the Unit last stood or did anything else. `beginDriveHere` in
 * movement.ts is the one place that begins a Drive without the Unit standing,
 * and gives the order a new one.
 */
export interface DriveStart {
  /** Where the Unit was when the Drive began, which need not be a Cell's centre. */
  readonly from: Vec;
  /** True while the Unit has had no Passenger inside since the Drive began. */
  empty: boolean;
}

/** The orders that carry a `DriveStart`: a move and an Attack-move. */
export type MoveOrAttackMoveOrder = Extract<UnitOrder, { readonly type: "move" | "attackMove" }>;

/**
 * True for a move or an Attack-move, the two orders a Troop Carrier is Collecting at the end of.
 * Not for the other orders that take a Unit somewhere (an attack, a Board, a Tend, harvesting).
 */
export function isMoveOrAttackMove(order: UnitOrder): order is MoveOrAttackMoveOrder {
  return order.type === "move" || order.type === "attackMove";
}

/** What a Unit is currently doing. Later features add their own variants. */
export type UnitOrder =
  | { readonly type: "idle" }
  | { readonly type: "move"; readonly plan: MovePlan; drive: DriveStart }
  | { readonly type: "attack"; readonly targetId: EntityId; chase: MovePlan | null }
  /**
   * On an Attack-move: walking the plan, and standing (`firing`) whenever an enemy is in range.
   * `spot` is the short walk to a Cell of its own when it stopped on top of another own Unit;
   * `settled` says it has taken its place for this stand and will not shuffle again.
   */
  | { readonly type: "attackMove"; readonly plan: MovePlan; drive: DriveStart; firing: boolean; spot: MovePlan | null; settled: boolean }
  | HarvestOrder
  | Tending
  | Boarding;

/** A shot fired during a Tick, kept so drawing can show a tracer. Positions in Cell units. */
export interface Shot {
  readonly fromX: number;
  readonly fromY: number;
  readonly toX: number;
  readonly toY: number;
  readonly tick: number;
}

/**
 * A target that was worked on by a Tend during a Tick, kept so drawing can show
 * it. Health comes back in whole points, so not every such Tick adds any: the
 * work is listed all the same, as one unbroken effect.
 */
export interface Tended {
  readonly targetId: EntityId;
  /** The support Units that worked on it in that Tick, in the order they did. */
  readonly unitIds: EntityId[];
  readonly tick: number;
}

/**
 * A Unit that got into ("board") or out of ("unload") a Troop Carrier, kept
 * until the next Tick is over so drawing and sound can show it. "board" is for
 * every way in: a Unit taken in by Collecting looks and sounds the same as one
 * a Board Command sent, so it has no event of its own. It does not name the
 * Troop Carrier, which may be out of the sight of a Player shown it.
 */
export interface PassengerEvent {
  readonly type: "board" | "unload";
  /** The id the Unit has among a view's `units` while it is on the Map. */
  readonly unitId: EntityId;
  readonly kind: UnitKind;
  readonly owner: PlayerId;
  /** Where the Unit stood, in Cell units: before it got in, or once it was out. */
  readonly x: number;
  readonly y: number;
  /** The Tick it happened in. */
  readonly tick: number;
}

/**
 * A Building that was sold, kept until the next Tick is over so drawing and
 * sound can tell it from one destroyed. The Building is gone from the Match,
 * so the note carries what it was and where it stood.
 */
export interface Sale {
  /** The id the Building had among a view's `buildings`. */
  readonly buildingId: EntityId;
  readonly kind: BuildingKind;
  readonly owner: PlayerId;
  /** Top-left Cell of the footprint it stood on. */
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** The Tick it was sold in. */
  readonly tick: number;
}

/**
 * A Building that did not appear where a place Command put it: its Player's
 * view allowed the spot, and a Building that Player could not see stood on it.
 * Kept until the next Tick is over so its Player can be told. It names what
 * was to be placed and where, which that Player chose, and nothing of what
 * was in the way: not its kind, and not which Cell of the footprint it stood
 * on. A Wall's footprint is one Cell, so a blocked Wall does tell the Cell.
 */
export interface BlockedPlacement {
  readonly kind: BuildingKind;
  /** The Player who placed it, and the only one shown this. */
  readonly owner: PlayerId;
  /** Top-left Cell of the footprint it was to stand on. */
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** The Tick it was blocked in. */
  readonly tick: number;
}

export interface UnitState {
  readonly id: EntityId;
  readonly kind: UnitKind;
  readonly owner: PlayerId;
  /** Position in Cell units (Cell centre = whole + 0.5). */
  x: number;
  y: number;
  /** Position at the start of the current Tick, for smooth drawing. */
  prevX: number;
  prevY: number;
  hp: number;
  /** Ticks until the Unit's weapon can fire again. */
  reloadLeft: number;
  order: UnitOrder;
  /** Ore carried; only Harvesters ever hold any. */
  cargo: number;
  /**
   * The Passengers inside, in the order they got in; only a Troop Carrier ever
   * holds any. A Passenger is in this list and not in the Match's Units, so
   * every rule that walks the Units leaves it out without having to ask.
   */
  readonly passengers: UnitState[];
  /**
   * The move or Attack-move order the Unit was on when the current Tick began, or
   * null when it was on neither. Standing idle later in the same Tick, it has
   * just finished that Drive, which is when a Troop Carrier is Collecting.
   * It is the order itself and how its Drive began is read through it, so
   * whatever the Tick did to the order's `drive` (a Passenger got in, an
   * Unload began a new one) is what is read here: there is no second note of
   * the Drive to keep in step.
   */
  moveAtTickStart: MoveOrAttackMoveOrder | null;
  /**
   * The places a Troop Carrier put Passengers out that it has not yet left
   * behind: it is not Collecting at a stop too near any of them, whatever it
   * has done between. A place is dropped once it is off its Drive far
   * enough from it (`collectPassengers` in passengers.ts), so the list stays
   * as short as the Unloads round where it is.
   */
  putOutAt: Vec[];
  /**
   * The Unit's Tend back-offs: the Tend targets it found no way to, each with
   * the Tick until which it will not go to that one by itself again.
   */
  readonly tendBackOff: Map<EntityId, number>;
  /**
   * Where each target this Unit could Tend within its seek radius stood at the
   * Unit's last look. By itself it goes only to one that has not moved since,
   * or it would trail a marching group across the Map, a leash at a time.
   */
  stoodAt: Map<EntityId, Vec>;
}

export interface BuildingState {
  readonly id: EntityId;
  readonly kind: BuildingKind;
  readonly owner: PlayerId;
  /** Top-left Cell of the footprint. */
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  hp: number;
  /** Ticks until the Building's weapon can fire again; only Turrets have one. */
  reloadLeft: number;
  /** Units waiting to be trained, oldest first; only the first one progresses. Empty for Buildings that don't train. */
  readonly queue: UnitKind[];
  /** Ticks spent on the first Unit in the queue. */
  trainTicksDone: number;
  /** Where newly trained Units head, or null to stay by the Building. */
  rallyPoint: CellPos | null;
  /** A new Refinery's free Harvester not yet out, waiting for a free Cell beside it. */
  freeHarvesterDue: boolean;
}

/** The Building the HQ is working on. It is finished once `ticksDone` reaches its build time. */
export interface ProductionState {
  readonly kind: BuildingKind;
  ticksDone: number;
}

export interface PlayerState {
  readonly id: PlayerId;
  credits: number;
  /** One Building at a time, from start until it is placed or cancelled. */
  production: ProductionState | null;
}

export type MatchStatus =
  | { readonly state: "running" }
  | { readonly state: "victory"; readonly winner: PlayerId };

export interface MatchState {
  tick: number;
  readonly rng: Rng;
  readonly width: number;
  readonly height: number;
  /** Indexed by cellIndex(). */
  readonly terrain: readonly Terrain[];
  /** Ore left in each Cell. */
  readonly ore: number[];
  /** Id of the Building covering each Cell, or 0. */
  readonly buildingAt: number[];
  readonly players: readonly [PlayerState, PlayerState];
  /** Insertion-ordered, so iteration is deterministic. */
  readonly units: Map<EntityId, UnitState>;
  readonly buildings: Map<EntityId, BuildingState>;
  /** Fog of War per Player, indexed by PlayerId. */
  readonly fog: readonly [PlayerFog, PlayerFog];
  nextId: EntityId;
  status: MatchStatus;
  /** Shots fired during the last Tick; replaced every Tick. */
  shots: Shot[];
  /** Targets worked on by a Tend during the last Tick, whether or not it added a whole point; replaced every Tick. */
  tends: Tended[];
  /**
   * Units that got into or out of a Troop Carrier since the last Tick began: in
   * that Tick, or by a Command given after it. Each is dropped once a Tick has
   * run after it, so every one is in exactly one Tick's views.
   */
  passengerEvents: PassengerEvent[];
  /**
   * Buildings sold since the last Tick began, by a Command given after it.
   * Each is dropped once a Tick has run after it, as a passenger event is, so
   * every one is in exactly one Tick's views.
   */
  sales: Sale[];
  /** Placements blocked since the last Tick began, by a Command given after it; kept and dropped as a sale is. */
  blockedPlacements: BlockedPlacement[];
  /** Ids of the Units and Buildings that lost health during the last Tick; emptied every Tick. */
  readonly damaged: Set<EntityId>;
}

/** True for a Unit; false for a Building, or one as last seen: only those have a footprint. */
export function isUnit(t: UnitState | { readonly width: number }): t is UnitState {
  return !("width" in t);
}

export function cellIndex(m: MatchState, x: number, y: number): number {
  // The same layout as cellIndexIn, written out: this runs in every hot loop.
  return y * m.width + x;
}

export function inBounds(m: MatchState, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < m.width && y < m.height;
}

export function terrainAt(m: MatchState, x: number, y: number): Terrain | undefined {
  return inBounds(m, x, y) ? m.terrain[cellIndex(m, x, y)] : undefined;
}

/** True when a Unit may stand in the Cell: on the Map, passable terrain, no Building. */
export function isWalkable(m: MatchState, x: number, y: number): boolean {
  if (!inBounds(m, x, y)) return false;
  const i = cellIndex(m, x, y);
  return isPassableTerrain(m.terrain[i]!) && m.buildingAt[i] === 0;
}

export function spawnUnit(m: MatchState, owner: PlayerId, kind: UnitKind, cell: CellPos): UnitState {
  const x = cell.x + 0.5;
  const y = cell.y + 0.5;
  const unit: UnitState = {
    id: m.nextId++,
    kind,
    owner,
    x,
    y,
    prevX: x,
    prevY: y,
    hp: UNIT_STATS[kind].maxHp,
    reloadLeft: 0,
    // Harvesters go to work as soon as they exist, so nobody has to tell them.
    order: kind === "harvester" ? startHarvesting() : { type: "idle" },
    cargo: 0,
    passengers: [],
    moveAtTickStart: null,
    putOutAt: [],
    tendBackOff: new Map(),
    stoodAt: new Map(),
  };
  m.units.set(unit.id, unit);
  return unit;
}

/** Adds a Building with its footprint. Callers check placement rules first. */
export function addBuilding(m: MatchState, owner: PlayerId, kind: BuildingKind, at: CellPos): BuildingState {
  const stats = BUILDING_STATS[kind];
  const building: BuildingState = {
    id: m.nextId++,
    kind,
    owner,
    x: at.x,
    y: at.y,
    width: stats.width,
    height: stats.height,
    hp: stats.maxHp,
    reloadLeft: 0,
    queue: [],
    trainTicksDone: 0,
    rallyPoint: null,
    freeHarvesterDue: false,
  };
  for (let dy = 0; dy < building.height; dy++) {
    for (let dx = 0; dx < building.width; dx++) {
      m.buildingAt[cellIndex(m, at.x + dx, at.y + dy)] = building.id;
    }
  }
  m.buildings.set(building.id, building);
  return building;
}

export function removeBuilding(m: MatchState, building: BuildingState): void {
  for (let dy = 0; dy < building.height; dy++) {
    for (let dx = 0; dx < building.width; dx++) {
      const i = cellIndex(m, building.x + dx, building.y + dy);
      if (m.buildingAt[i] === building.id) m.buildingAt[i] = 0;
    }
  }
  m.buildings.delete(building.id);
}

/** The Player's own Units among the given ids. Unknown and enemy ids are dropped, and so are Passengers, who take no Commands while inside. */
export function ownUnits(m: MatchState, player: PlayerId, ids: readonly EntityId[]): UnitState[] {
  const out: UnitState[] = [];
  for (const id of ids) {
    const u = m.units.get(id);
    if (u && u.owner === player) out.push(u);
  }
  return out;
}
