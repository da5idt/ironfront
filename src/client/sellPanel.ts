import { type BuildingKind, type BuildingView, canSell, type Command, type EntityId, type PlayerView, TRAINS } from "../sim";
import { menuButtonRects } from "./buildPanel";
import { type Rect, TRAIN_MENU_SLOTS } from "./layout";

// Sell in the side panel: which Building a press of the Sell button or of the
// sell key would sell, and where the button is. Pure, like buildPanel.ts and
// trainPanel.ts, so main.ts hit-tests and the painter draws from the same
// functions.

/** What the Sell button says under its name, a line each where there is room. The first is held to `SELL.refundShare` by a test. */
export const SELL_HINTS: readonly string[] = ["Half its cost back.", "Gone at once."];

/** What Sell reads from a PlayerView. */
export type SellView = Pick<PlayerView, "playerId" | "buildings">;

/**
 * The Building a Sell would sell: the selected one, when it is the Player's
 * own, may be sold (not the HQ) and no Unit is selected with it. Null
 * otherwise, so a stray press of the key sells nothing the person did not
 * pick out by itself.
 */
export function sellTarget(view: SellView, selectedUnits: number, selectedBuilding: EntityId | null): BuildingView | null {
  if (selectedBuilding === null || selectedUnits > 0) return null;
  const b = view.buildings.find((b) => b.id === selectedBuilding);
  return b && b.owner === view.playerId && !b.remembered && canSell(b.kind) ? b : null;
}

/** What the sell key does: the Sell Command for the Building Sell would sell, or null to do nothing. */
export function sellKeyCommand(view: SellView, selectedUnits: number, selectedBuilding: EntityId | null): Command | null {
  const target = sellTarget(view, selectedUnits, selectedBuilding);
  return target ? { type: "sell", buildingId: target.id } : null;
}

/**
 * Where the Sell button is with a Building of that kind selected: in the
 * place after its last train button, or the first place for a Building that
 * trains nothing. The layout counts that place with the longest train menu,
 * so it is always there.
 */
export function sellButton(area: Rect, kind: BuildingKind): Rect {
  const trains = TRAINS[kind]?.length ?? 0;
  return menuButtonRects(area, trains + 1, TRAIN_MENU_SLOTS)[trains]!;
}
