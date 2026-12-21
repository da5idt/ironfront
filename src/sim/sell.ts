import type { CommandResult } from "./commands";
import { OK, reject } from "./commands";
import type { CommandHandler } from "./handlers";
import type { MatchState } from "./state";
import { removeBuilding } from "./state";
import { BUILDING_STATS, SELL, UNIT_STATS } from "./tuning";
import type { BuildingKind } from "./types";

// Sell: a Player gives up one of its Buildings for part of its cost. There is
// no countdown: the Building is gone on the Command, like a cancelled one, and
// what it was doing ends with it. A sold Building is not a destroyed one, so
// the Match keeps a note of the sale for the views.

/** False for the one Building that cannot be sold: with the HQ a Player could lose the Match on one key. */
export function canSell(kind: BuildingKind): boolean {
  return kind !== "hq";
}

/** The Credits that come back for a Building of this kind, whatever its health. */
export function saleValue(kind: BuildingKind): number {
  return Math.floor(BUILDING_STATS[kind].cost * SELL.refundShare);
}

export const handleSell: CommandHandler<"sell"> = (m, player, command): CommandResult => {
  const b = m.buildings.get(command.buildingId);
  // One answer for the other Player's Building and for an id that names none, so it tells nothing of what stands in Fog of War.
  if (!b || b.owner !== player) return reject("not an own Building");
  if (!canSell(b.kind)) return reject("the HQ cannot be sold");
  const state = m.players[player];
  // Units paid for and not yet out come back whole, the one in training too, as a cancelled one does.
  for (const kind of b.queue) state.credits += UNIT_STATS[kind].cost;
  state.credits += saleValue(b.kind);
  m.sales.push({
    buildingId: b.id,
    kind: b.kind,
    owner: b.owner,
    x: b.x,
    y: b.y,
    width: b.width,
    height: b.height,
    tick: m.tick,
  });
  removeBuilding(m, b);
  return OK;
};

/** Per-Tick system, with the first: drops the sales the last Tick's views have shown; those of a Command since are of this Tick and stay. */
export function forgetShownSales(m: MatchState): void {
  if (m.sales.length > 0) m.sales = m.sales.filter((s) => s.tick >= m.tick);
}
