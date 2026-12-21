import {
  BUILDING_STATS,
  type CellPos,
  cellIndexIn,
  type Command,
  ECONOMY,
  type EntityId,
  isArmed,
  OPPONENT,
  type PlayerView,
  UNIT_STATS,
  type UnitView,
} from "../sim";
import { hqCentre, ownBuildings } from "./base";

// Where the Computer Opponent's Harvesters dig. The Simulation keeps a Harvester
// working the field it was sent to, so the Opponent only has to choose fields:
// the known Ore nearest its Refineries, avoiding ground where enemy fighters
// were seen lately, so its economy doesn't walk into an army and die out.

/** Where enemy fighters were last seen, by id, kept between thinks. */
export type DangerMemory = Map<EntityId, { readonly x: number; readonly y: number; readonly tick: number }>;

/**
 * Notes Visible armed enemy Units and forgets sightings older than
 * OPPONENT.dangerTicks. A fighter no longer in the view is also forgotten at
 * once when the ground round where it was last seen is all Visible now: it
 * cannot have got out of sight from the middle of it between two thinks, so
 * it fell there (or got into a Troop Carrier, which is then the one seen),
 * and a dead scout keeps no Ore unsafe.
 */
export function rememberDanger(memory: DangerMemory, view: PlayerView): void {
  const inView = new Set<EntityId>();
  for (const u of view.units) {
    if (u.owner === view.playerId || !isArmed(UNIT_STATS[u.kind])) continue;
    memory.set(u.id, { x: u.x, y: u.y, tick: view.tick });
    inView.add(u.id);
  }
  for (const [id, seen] of memory) {
    if (view.tick - seen.tick > OPPONENT.dangerTicks || (!inView.has(id) && groundIsVisible(view, seen))) memory.delete(id);
  }
}

/**
 * How much ground round a last sighting must be Visible for the fighter to count as fallen, in Cells each way:
 * as far as the fastest Unit gets between two thinks, so wherever it could have got to is in sight. Wider, and a
 * scout shot beside a lone Rifleman, who sees five Cells, would not count.
 */
export const GONE_RADIUS = 2;

/** Whether every Cell within GONE_RADIUS of the place is on the Map and Visible now. */
function groundIsVisible(view: PlayerView, at: { readonly x: number; readonly y: number }): boolean {
  const { width, height, visibility } = view.map;
  const cx = Math.floor(at.x);
  const cy = Math.floor(at.y);
  for (let y = cy - GONE_RADIUS; y <= cy + GONE_RADIUS; y++) {
    for (let x = cx - GONE_RADIUS; x <= cx + GONE_RADIUS; x++) {
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      if (visibility[cellIndexIn(view.map, x, y)] !== "visible") return false;
    }
  }
  return true;
}

/** True when no enemy fighter was seen lately, and no known enemy Turret stands, near the Cell. */
export function isSafe(view: PlayerView, memory: DangerMemory, cell: CellPos): boolean {
  const x = cell.x + 0.5;
  const y = cell.y + 0.5;
  for (const seen of memory.values()) if (Math.hypot(seen.x - x, seen.y - y) <= OPPONENT.dangerRadius) return false;
  return !view.buildings.some(
    (b) =>
      b.owner !== view.playerId &&
      isArmed(BUILDING_STATS[b.kind]) &&
      Math.hypot(b.x + b.width / 2 - x, b.y + b.height / 2 - y) <= BUILDING_STATS[b.kind].range + 2,
  );
}

function knownOre(view: PlayerView, cell: CellPos): boolean {
  return view.map.ore[cellIndexIn(view.map, cell.x, cell.y)]! > 0;
}

/** Cells round a chosen Ore Cell that count as the same field. */
const FIELD_RADIUS = 3;

/**
 * True while known Ore is left near the chosen Cell. The Simulation moves a
 * Harvester on to the next Cell of its field by itself, so the Opponent only
 * steps in once the whole field is dug out.
 */
function fieldHasOre(view: PlayerView, field: CellPos): boolean {
  const { width, height } = view.map;
  for (let y = Math.max(0, field.y - FIELD_RADIUS); y <= Math.min(height - 1, field.y + FIELD_RADIUS); y++) {
    for (let x = Math.max(0, field.x - FIELD_RADIUS); x <= Math.min(width - 1, field.x + FIELD_RADIUS); x++) {
      if (knownOre(view, { x, y })) return true;
    }
  }
  return false;
}

/**
 * The known Ore Cell nearest `from` that is safe, or the nearest of any when
 * none is; null when the Opponent knows of no Ore. Known Ore includes
 * remembered amounts in Fogged Cells. Ties go to the top-most, then left-most Cell.
 */
export function chooseOre(view: PlayerView, memory: DangerMemory, from: { x: number; y: number }): CellPos | null {
  let best: CellPos | null = null;
  let bestSafe = false;
  let bestD = Infinity;
  const { width, height } = view.map;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const cell = { x, y };
      if (!knownOre(view, cell)) continue;
      const d = (x + 0.5 - from.x) ** 2 + (y + 0.5 - from.y) ** 2;
      // Only a nearer Cell can beat a safe one, so skip the safety check for the rest.
      if (bestSafe && d >= bestD) continue;
      const safe = isSafe(view, memory, cell);
      if ((safe && !bestSafe) || (safe === bestSafe && d < bestD)) {
        best = cell;
        bestSafe = safe;
        bestD = d;
      }
    }
  }
  return best;
}

/** The centre of the own Refinery nearest the Harvester, or of the HQ when there is none. */
function homeOf(view: PlayerView, u: UnitView): { x: number; y: number } {
  let best: { x: number; y: number } | null = null;
  let bestD = Infinity;
  for (const b of ownBuildings(view)) {
    if (b.kind !== "refinery") continue;
    const c = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    const d = Math.hypot(c.x - u.x, c.y - u.y);
    if (d < bestD) {
      best = c;
      bestD = d;
    }
  }
  const hq = hqCentre(view);
  return best ?? { x: hq.x + 0.5, y: hq.y + 0.5 };
}

/** Thinks a Harvester may stand still with the same cargo before it counts as idle. */
const IDLE_THINKS = 6;

/** For each Harvester working a field farther off than it would like: the nearer Ore Cell it passed over as unsafe. */
export type PassedOver = Map<EntityId, CellPos>;

/** No sightings: what the choice of Ore would be if nowhere were unsafe. */
const NOWHERE_UNSAFE: DangerMemory = new Map();

const sameCell = (a: CellPos, b: CellPos): boolean => a.x === b.x && a.y === b.y;

/**
 * Gives each Harvester an Ore Cell to work and changes it only when its field
 * is dug out, turns unsafe, or the Harvester has stopped working. A full
 * Harvester is left to unload first. `fields` holds each Harvester's Cell
 * between thinks.
 *
 * A Harvester kept off the nearest Ore by a sighting works a field farther
 * off, and `passedOver` holds the Cell it would have had. Once that Cell is
 * safe again (the sighting is old) it chooses afresh, which brings it back:
 * left on the far field for the rest of the Match, one enemy scout walking by
 * in the opening would cost the Opponent most of its income.
 *
 * A field is noted as soon as the Command is given, without waiting to hear
 * whether it was accepted. That is sound because the Simulation judges a
 * harvest Command by the Ore the Player believes is there, which is exactly
 * what this view shows: a known Ore Cell picked for an own Harvester can't be
 * refused. Should one be refused anyway, the Harvester stands still and the
 * idle check re-chooses after IDLE_THINKS, so no order repeats every think.
 */
export function harvestCommands(
  view: PlayerView,
  memory: DangerMemory,
  fields: Map<EntityId, CellPos>,
  stillFor: (u: UnitView) => number,
  passedOver: PassedOver,
): Command[] {
  const commands: Command[] = [];
  for (const u of view.units) {
    if (u.owner !== view.playerId || u.kind !== "harvester") continue;
    const field = fields.get(u.id);
    const idle = stillFor(u) >= IDLE_THINKS;
    const passed = passedOver.get(u.id);
    const nearerIsOpen = passed !== undefined && (!knownOre(view, passed) || isSafe(view, memory, passed));
    if (field && !idle && !nearerIsOpen && fieldHasOre(view, field) && isSafe(view, memory, field)) continue;
    if (u.cargo >= ECONOMY.harvesterCapacity) continue;
    const home = homeOf(view, u);
    const ore = chooseOre(view, memory, home);
    if (!ore) continue;
    const nearest = chooseOre(view, NOWHERE_UNSAFE, home);
    if (nearest && !sameCell(nearest, ore)) passedOver.set(u.id, nearest);
    else passedOver.delete(u.id);
    // Nothing better than where it is going: leave it be rather than repeat the order.
    if (!idle && field && sameCell(ore, field)) continue;
    fields.set(u.id, ore);
    commands.push({ type: "harvest", unitIds: [u.id], target: ore });
  }
  return commands;
}
