import {
  BUILDING_STATS,
  type BuildingKind,
  type BuildingView,
  type CellPos,
  cellIndexIn,
  type Command,
  type Footprint,
  OPPONENT,
  type PlayerView,
  powerDraw,
  TRAINS,
  UNIT_STATS,
  type UnitKind,
} from "../sim";
import { hqCentre, ownBuildings, ownPassengers } from "./base";
import { findBuildSite } from "./buildSite";
import { chooseOre, type DangerMemory } from "./harvesting";

// The Computer Opponent's base and economy: what the HQ builds next, where it
// goes, what the Barracks, Vehicle Factory and Hospital train, and keeping Harvesters busy.

/**
 * The fixed build order, as how many of each kind should stand once that step
 * is done (the starting Refinery counts), so a lost Building is rebuilt before
 * the order moves on. It is one the prerequisites allow: no step needs a
 * Building that a step after it builds, so the HQ is never asked for a locked
 * one, and what unlocks the rest (the Barracks, a Refinery, the Power Plant)
 * is put back first when it is lost.
 *
 * The Power Plant has its own step because the Vehicle Factory needs one
 * standing. It comes where keeping in power already put it, before the second
 * Refinery, which the HQ's own supply does not cover beside a Barracks; the
 * Power Plants after this one are still built as power asks (nextBuilding).
 */
export const BUILD_ORDER: readonly (readonly [BuildingKind, number])[] = [
  ["barracks", 1],
  ["powerPlant", 1],
  ["refinery", 2],
  ["vehicleFactory", 1],
  ["turret", 1],
];

/** Cells from the HQ towards the Map's middle where new Units gather and Turrets go. */
const RALLY_DISTANCE = 7;

const hasHq = (view: PlayerView): boolean => ownBuildings(view).some((b) => b.kind === "hq");

function count(buildings: readonly BuildingView[], kind: BuildingKind): number {
  return buildings.filter((b) => b.kind === kind).length;
}

/** The next Building the fixed build order still lacks, or null once it is all standing. */
export function nextInOrder(own: readonly BuildingView[]): BuildingKind | null {
  for (const [kind, total] of BUILD_ORDER) if (count(own, kind) < total) return kind;
  return null;
}

/** What to build after the order: Turrets and Barracks in turn, two Turrets per Barracks. */
function nextExtra(own: readonly BuildingView[]): BuildingKind | null {
  const barracks = count(own, "barracks");
  const turrets = count(own, "turret");
  if (turrets < OPPONENT.mostTurrets && (turrets < barracks * 2 || barracks >= OPPONENT.mostBarracks)) return "turret";
  if (barracks < OPPONENT.mostBarracks) return "barracks";
  return null;
}

/**
 * What the attack waves can spare for support (the Hospital, Medics, Mechanics
 * and the Troop Carrier), as the Opponent leading the waves tells it.
 */
export interface WaveNeeds {
  /**
   * Whether the first wave has set off. Until then nothing is spent on
   * support, so the first wave finds the base and the army exactly as large as
   * they were before the Opponent kept any.
   */
  readonly firstWaveSent: boolean;
  /** Whether the army at home is already enough for the next wave. */
  readonly nextWaveCovered: boolean;
}

/**
 * The one Hospital, wanted once the build order stands and the first wave has
 * set off, and then before the extras still to come: those go on for most of
 * a Match, and behind them it would come too late to Heal anyone who comes home hurt.
 */
function nextHospital(own: readonly BuildingView[], waves: WaveNeeds): BuildingKind | null {
  return waves.firstWaveSent && count(own, "hospital") === 0 ? "hospital" : null;
}

/**
 * What the HQ starts next. The Opponent keeps itself in power: short of power
 * (it lost a Power Plant), a Power Plant comes before anything else, wanted or
 * not; and before a Building whose draw would leave it short, a Power Plant
 * comes first. It goes by its own view's supply and draw, as the person does
 * by the side panel.
 */
function nextBuilding(view: PlayerView, waves: WaveNeeds): BuildingKind | null {
  const own = ownBuildings(view);
  const wanted = nextInOrder(own) ?? nextHospital(own, waves) ?? nextExtra(own);
  const { supply, draw, short } = view.power;
  if (short || (wanted !== null && draw + powerDraw(wanted) > supply)) return "powerPlant";
  return wanted;
}

/**
 * Credits to hold back while the HQ saves for its next Building, so training
 * never starves the base. Once the HQ is busy (already paid) training gets the lot,
 * and so it does with the HQ lost: nothing is left to build what the Credits were kept for.
 */
function buildReserve(view: PlayerView, waves: WaveNeeds): number {
  if (view.production || !hasHq(view)) return 0;
  const next = nextBuilding(view, waves);
  return next ? BUILDING_STATS[next].cost : 0;
}

/** A Cell `distance` from the HQ along the line to the Map's middle: the side attacks come from. */
export function towardsMiddle(view: PlayerView, distance: number): CellPos {
  const from = hqCentre(view);
  const dx = view.map.width / 2 - from.x;
  const dy = view.map.height / 2 - from.y;
  const len = Math.hypot(dx, dy) || 1;
  return {
    x: Math.round(from.x + (dx / len) * distance),
    y: Math.round(from.y + (dy / len) * distance),
  };
}

export function rallyPoint(view: PlayerView): CellPos {
  return towardsMiddle(view, RALLY_DISTANCE);
}

/** Where a kind of Building should go: Refineries by the Ore, Turrets on the side attacks come from. */
function siteWanted(view: PlayerView, kind: BuildingKind): CellPos {
  const hq = hqCentre(view);
  // The Ore the Harvesters would pick from home, so the new Refinery sits by the field they will work.
  if (kind === "refinery") return chooseOre(view, NO_DANGER, { x: hq.x + 0.5, y: hq.y + 0.5 }) ?? hq;
  if (kind === "turret") return towardsMiddle(view, RALLY_DISTANCE - 2);
  return hq;
}

/** A Refinery stays put, so enemy fighters passing by do not count; only known Turrets keep it from a field. */
const NO_DANGER: DangerMemory = new Map();

/** Thinks in a row a finished Building may find no site before the HQ gives up on it. */
const PLACE_ATTEMPTS = 30;

/** What the Opponent keeps between thinks about placing its Buildings. */
export interface PlacementMemory {
  /** Thinks in a row the finished Building found no site. */
  thinksWithoutSite: number;
  /** The Building its last think placed and where, until the next think has looked for it. */
  placedLast: (Footprint & { readonly kind: BuildingKind }) | null;
  /**
   * Footprints its view showed free where the Building did not appear: a
   * Building it has not seen is on some Cell of each. One stays until the
   * Opponent sees all of it at once, since then its view tells what is there.
   */
  readonly blocked: Footprint[];
}

export function createPlacementMemory(): PlacementMemory {
  return { thinksWithoutSite: 0, placedLast: null, blocked: [] };
}

/**
 * Finds out from the view alone whether the last think's placement was
 * blocked: the HQ holds the Building no longer and it is not where it was
 * put. The blocked placement itself is in one Tick's views only, and the
 * Opponent does not think every Tick.
 */
function notePlacements(view: PlayerView, memory: PlacementMemory): void {
  const put = memory.placedLast;
  memory.placedLast = null;
  const stands = put !== null && ownBuildings(view).some((b) => b.kind === put.kind && b.x === put.x && b.y === put.y);
  if (put && !stands && !view.production) memory.blocked.push(put);
  const seenWhole = (f: Footprint): boolean => {
    for (let y = f.y; y < f.y + f.height; y++) {
      for (let x = f.x; x < f.x + f.width; x++) if (view.map.visibility[cellIndexIn(view.map, x, y)] !== "visible") return false;
    }
    return true;
  };
  for (let i = memory.blocked.length - 1; i >= 0; i--) if (seenWhole(memory.blocked[i]!)) memory.blocked.splice(i, 1);
}

/** The HQ's next step: place what is finished, or start what comes next. */
export function buildCommands(view: PlayerView, memory: PlacementMemory, waves: WaveNeeds): Command[] {
  notePlacements(view, memory);
  const production = view.production;
  if (production?.ready) {
    const at = findBuildSite(view, production.kind, siteWanted(view, production.kind), memory.blocked);
    if (at) {
      memory.thinksWithoutSite = 0;
      const { width, height } = BUILDING_STATS[production.kind];
      memory.placedLast = { kind: production.kind, x: at.x, y: at.y, width, height };
      return [{ type: "placeBuilding", at }];
    }
    memory.thinksWithoutSite++;
    if (memory.thinksWithoutSite < PLACE_ATTEMPTS) return [];
    // Credits come back on cancel, so a Building with nowhere to go is not a loss.
    // The next Building starts with a clean count, or it would be cancelled on its first miss.
    memory.thinksWithoutSite = 0;
    return [{ type: "cancelBuilding" }];
  }
  if (production || !hasHq(view)) return [];
  const kind = nextBuilding(view, waves);
  if (!kind) return [];
  // Short of Harvesters, the HQ leaves enough for one: Ore pays for everything else.
  // Not for a Power Plant: it is what stands between the Opponent and half speed, so it never waits.
  const held = kind === "vehicleFactory" || kind === "refinery" || kind === "powerPlant" ? 0 : harvesterHoldBack(view);
  return view.credits - held >= BUILDING_STATS[kind].cost ? [{ type: "startBuilding", kind }] : [];
}

function harvestersWanted(view: PlayerView): number {
  return Math.min(OPPONENT.mostHarvesters, count(ownBuildings(view), "refinery") * OPPONENT.harvestersPerRefinery);
}

/**
 * Credits kept back for a Harvester while the Opponent has fewer than it wants
 * and a Vehicle Factory to train one, so army and Turrets never spend the
 * economy into a corner it cannot climb out of.
 */
function harvesterHoldBack(view: PlayerView): number {
  const short = owned(view, "harvester") < harvestersWanted(view);
  return short && count(ownBuildings(view), "vehicleFactory") > 0 ? UNIT_STATS.harvester.cost : 0;
}

/** Units of a kind the Player has, counting those queued and those inside its Troop Carriers. */
function owned(view: PlayerView, kind: UnitKind): number {
  const queued = ownBuildings(view).reduce((n, b) => n + (b.training?.queue.filter((k) => k === kind).length ?? 0), 0);
  const onMap = view.units.filter((u) => u.owner === view.playerId && u.kind === kind).length;
  return onMap + ownPassengers(view).filter((p) => p.kind === kind).length + queued;
}

/**
 * The kinds kept that are no fighters (the support Units and the Troop
 * Carrier) and how many of each, in the order they are wanted when equally short.
 */
const NON_FIGHTERS_KEPT: readonly (readonly [UnitKind, number])[] = [
  ["medic", OPPONENT.mostMedics],
  ["mechanic", OPPONENT.mostMechanics],
  ["troopCarrier", OPPONENT.mostTroopCarriers],
];

/**
 * The support Units and the Troop Carrier the Player is short of, the kind
 * with the smallest share of its number first, so one of each comes before a
 * second of any. A kind nothing standing can train is left out, so waiting
 * for the Hospital holds nothing else up.
 */
function nonFightersWanted(view: PlayerView): UnitKind[] {
  const own = ownBuildings(view);
  return NON_FIGHTERS_KEPT.map(([kind, most], place) => ({ kind, share: owned(view, kind) / most, place }))
    .filter(({ kind, share }) => share < 1 && own.some((b) => b.training && TRAINS[b.kind]?.includes(kind)))
    .sort((a, b) => a.share - b.share || a.place - b.place)
    .map(({ kind }) => kind);
}

/** Whether more Credits are still to come: the Player knows of Ore, or a Harvester of its own carries some. */
function creditsToCome(view: PlayerView): boolean {
  return view.units.some((u) => u.owner === view.playerId && u.cargo > 0) || view.map.ore.some((amount) => amount > 0);
}

/**
 * The share of its army the Opponent keeps as each of the kinds it mixes in
 * beside its Riflemen and Raiders. The tuning file's numbers unless a caller
 * gives its own; all 0 is the Opponent without them.
 */
export interface ArsenalShares {
  readonly tank: number;
  readonly rocketGunner: number;
}

export const TUNED_ARSENAL: ArsenalShares = { tank: OPPONENT.tankShare, rocketGunner: OPPONENT.rocketGunnerShare };

/**
 * The mixed-in kinds, each with the kind whose turn it takes: the one the
 * same Building trains, so a think asks no Building for more than it did
 * before (the Vehicle Factory's queue is no longer than the kinds it was
 * already asked for at once). The one list of them: a wave takes its share
 * of each in this order.
 */
export const MIXED_IN: readonly { readonly kind: keyof ArsenalShares; readonly inPlaceOf: UnitKind }[] = [
  { kind: "tank", inPlaceOf: "raider" },
  { kind: "rocketGunner", inPlaceOf: "rifleman" },
];

/**
 * The army kinds to train next, most wanted first, or none once the army is
 * at its limit: whichever of Raiders and Riflemen is short of one Raider to
 * two Riflemen, then the other. While the army holds fewer Tanks than their
 * share a Tank takes the Raider's turn, and a Rocket Gunner the Rifleman's
 * likewise; a kind taking a turn goes first, as it is the dearer one and is
 * saved for.
 *
 * They are mixed in only once the first wave has set off, like the
 * support Units: a Tank costs nine Riflemen, so one wanted any sooner leaves that
 * wave a much smaller army at home behind it, and the opening of a Match is to
 * be what it was. A kind that is locked takes no turn (the Rocket Gunner
 * while there is no Vehicle Factory), so the Barracks goes on with Riflemen.
 * Nor does one that cannot be paid for when no more Credits are to come: a
 * Tank saved for then would hold every cheaper Unit back for good, and two
 * Opponents out of Ore stood facing each other with Credits unspent.
 */
function armyWanted(view: PlayerView, waves: WaveNeeds, arsenal: ArsenalShares): UnitKind[] {
  const riflemen = owned(view, "rifleman");
  const raiders = owned(view, "raider");
  const mixedIn = MIXED_IN.map((mix) => ({ ...mix, has: owned(view, mix.kind) }));
  const army = riflemen + raiders + mixedIn.reduce((n, { has }) => n + has, 0);
  if (army >= OPPONENT.mostArmy) return [];
  const turns: readonly UnitKind[] = raiders * 2 < riflemen ? RAIDER_FIRST : RIFLEMAN_FIRST;
  if (!waves.firstWaveSent) return [...turns];
  const canSaveFor = creditsToCome(view);
  const taking = mixedIn.filter(
    ({ kind, has }) =>
      has < arsenal[kind] * army && !view.locked.units[kind] && (canSaveFor || view.credits >= UNIT_STATS[kind].cost),
  );
  const taken = new Set(taking.map(({ inPlaceOf }) => inPlaceOf));
  return [...taking.map(({ kind }) => kind), ...turns.filter((kind) => !taken.has(kind))];
}

/**
 * Queues at most one Unit of each kind per think, in order of need: Harvesters
 * up to the target, then the army (armyWanted). When the most needed Unit
 * can't be paid for yet the Opponent saves for it rather than spending on the
 * next, so Tanks, Raiders and Harvesters aren't crowded out by cheap Riflemen.
 *
 * Medics, Mechanics and the Troop Carrier are wanted only once the build order
 * stands and the first wave has set off, so the opening of a Match is what it was
 * without them. From then on, while the army at home covers the next wave,
 * the one most wanted of them goes ahead of the army: behind the army, which
 * is short of its number for most of a Match, they came too late to matter or
 * never. Otherwise, and for the others, they come last, from what the army
 * leaves over.
 */
export function trainCommands(
  view: PlayerView,
  waves: WaveNeeds,
  arsenal: ArsenalShares,
  hqSpends: number,
): Command[] {
  const own = ownBuildings(view);
  const nonFighters = waves.firstWaveSent && nextInOrder(own) === null ? nonFightersWanted(view) : [];
  const wants: UnitKind[] = [];
  if (owned(view, "harvester") < harvestersWanted(view)) wants.push("harvester");
  if (waves.nextWaveCovered) wants.push(...nonFighters.splice(0, 1));
  wants.push(...armyWanted(view, waves, arsenal));
  wants.push(...nonFighters);
  // A Harvester pays for itself, so it may spend what the build order holds back,
  // but not what the HQ spends in this same think: both go by one view, and the
  // train Command would be rejected. Everything else leaves a Harvester's worth
  // while Harvesters are short.
  const reserve = buildReserve(view, waves) + harvesterHoldBack(view);
  let spent = 0;
  const commands: Command[] = [];
  for (const kind of wants) {
    const budget = view.credits - spent - (kind === "harvester" ? hqSpends : reserve);
    const trainer = own.find(
      (b) => b.training && TRAINS[b.kind]?.includes(kind) && b.training.queue.length < OPPONENT.queueDepth,
    );
    if (!trainer) continue;
    if (budget < UNIT_STATS[kind].cost) break;
    commands.push({ type: "train", buildingId: trainer.id, kind });
    spent += UNIT_STATS[kind].cost;
  }
  return commands;
}

const RAIDER_FIRST: readonly UnitKind[] = ["raider", "rifleman"];
const RIFLEMAN_FIRST: readonly UnitKind[] = ["rifleman", "raider"];

/** Sends new Units to gather in front of the base. */
export function rallyCommands(view: PlayerView): Command[] {
  const target = rallyPoint(view);
  return ownBuildings(view)
    .filter((b) => b.training && (b.training.rallyPoint?.x !== target.x || b.training.rallyPoint?.y !== target.y))
    .map((b) => ({ type: "setRallyPoint", buildingId: b.id, target }));
}
