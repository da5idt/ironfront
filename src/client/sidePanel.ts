import type { BuildingKind, BuildingView, EntityId, PlayerView, UnitKind } from "../sim";
import { buildButtons, buttonAt, buttonState, type PanelAction, panelClick, tabAt } from "./buildPanel";
import type { BuildTabId } from "./buildTabs";
import { contains, type Rect } from "./layout";
import { sellButton, sellTarget } from "./sellPanel";
import { trainButtonAt, trainButtons, trainButtonState, trainClick, trainerOf } from "./trainPanel";

// The side panel as one set of buttons, whichever menu it shows: the HQ's
// build buttons on the build tab on show, or the selected Barracks' or Vehicle
// Factory's train buttons.
// A menu key (keys.ts) and a click both go through sidePanelPress, so a key starts,
// places and trains exactly as a left-click on its button does. The one
// difference is on purpose: a key never cancels (cancelling is a right-click).
// A selected Building that can be sold has its Sell button after its train
// buttons; one that trains nothing shows that button alone, in place of the
// build menu. No menu key reaches the Sell button: it has a key of its own.

/** What the side panel reads from a PlayerView. */
export type SidePanelView = Pick<PlayerView, "playerId" | "credits" | "production" | "buildings" | "locked">;

/** Which button: the one under a point on screen, or the one at an index from the top (0 is the top button), as a menu key names it. */
export type ButtonTarget = { readonly point: { readonly x: number; readonly y: number } } | { readonly index: number };

/**
 * What the targeted button builds or trains, or null when the target names no
 * button. `under` is the menu's own hit test for a point.
 */
function targeted<B extends { readonly kind: unknown }>(
  buttons: readonly B[],
  target: ButtonTarget,
  under: (buttons: readonly B[], x: number, y: number) => B["kind"] | null,
): B["kind"] | null {
  if ("index" in target) return buttons[target.index]?.kind ?? null;
  return under(buttons, target.point.x, target.point.y);
}

/** The selected Building when the panel shows a Sell button for it, else null. With a Building selected no Unit is, so none is counted. */
export function sellableOf(view: SidePanelView, selectedBuilding: EntityId | null): BuildingView | null {
  return sellTarget(view, 0, selectedBuilding);
}

/** True when the target is a point on the Sell button of the Building the panel would sell. */
function onSellButton(sellable: BuildingView | null, area: Rect, target: ButtonTarget): sellable is BuildingView {
  return sellable !== null && "point" in target && contains(sellButton(area, sellable.kind), target.point.x, target.point.y);
}

/**
 * True while the panel shows the HQ's build menu, with its tab row: nothing
 * selected that has a menu of its own (train buttons, or a lone Sell button).
 */
export function showsBuildMenu(view: SidePanelView, selectedBuilding: EntityId | null): boolean {
  return trainerOf(view.buildings, selectedBuilding) === null && sellableOf(view, selectedBuilding) === null;
}

/** The build tab under a point of the panel, or null: off the tab row, or the build menu is not the one showing. */
export function tabPress(
  view: SidePanelView,
  selectedBuilding: EntityId | null,
  area: Rect,
  point: { readonly x: number; readonly y: number },
): BuildTabId | null {
  return showsBuildMenu(view, selectedBuilding) ? tabAt(area, point.x, point.y) : null;
}

/** What pressing a button means; null when there is no such button or it is greyed out. `tab` is the build tab on show. */
export function sidePanelPress(
  view: SidePanelView,
  selectedBuilding: EntityId | null,
  tab: BuildTabId,
  area: Rect,
  target: ButtonTarget,
  button: "left" | "right",
): PanelAction | null {
  const sellable = sellableOf(view, selectedBuilding);
  if (onSellButton(sellable, area, target)) {
    // Only a left-click sells: a right-click cancels things elsewhere on the panel, and must not cost a Building here.
    return button === "left" ? { type: "command", command: { type: "sell", buildingId: sellable.id } } : null;
  }
  const trainer = trainerOf(view.buildings, selectedBuilding);
  if (trainer) {
    const kind = targeted(trainButtons(area, trainer.kind), target, trainButtonAt);
    const command = kind ? trainClick(trainer.id, trainer.training, view.credits, kind, button, view.locked.units) : null;
    return command ? { type: "command", command } : null;
  }
  // Its Sell button is all the panel shows for a Building that trains nothing.
  if (sellable) return null;
  const kind = targeted(buildButtons(area, tab), target, buttonAt);
  if (!kind) return null;
  // Cancelling stays a mouse action: a second tap of the key that started a Building must not throw it away.
  if ("index" in target && buttonState(view, kind) === "building") return null;
  return panelClick(view, kind, button);
}

/**
 * True when a left press lands on a button that is greyed out only because
 * the Player cannot pay for it: the moment for the "Not enough Credits"
 * alert. A busy HQ or a full queue refuses for another reason and is not one.
 */
export function creditsShortPress(
  view: SidePanelView,
  selectedBuilding: EntityId | null,
  tab: BuildTabId,
  area: Rect,
  target: ButtonTarget,
  button: "left" | "right",
): boolean {
  if (button !== "left") return false;
  const trainer = trainerOf(view.buildings, selectedBuilding);
  if (trainer) {
    const kind = targeted(trainButtons(area, trainer.kind), target, trainButtonAt);
    return kind !== null && trainButtonState(view.credits, trainer.training, kind, view.locked.units).status === "unaffordable";
  }
  if (sellableOf(view, selectedBuilding)) return false;
  const kind = targeted(buildButtons(area, tab), target, buttonAt);
  return kind !== null && buttonState(view, kind) === "unaffordable";
}

/** A locked button that was pressed: what it would build or train, and the Buildings that still needs. */
export interface LockedPress {
  readonly kind: BuildingKind | UnitKind;
  readonly needs: readonly BuildingKind[];
}

/**
 * The locked button a left press lands on, by key or by click, or null when
 * the press is on anything else. Such a press gives no Command (sidePanelPress
 * answers null for it); this is so the panel can point at the reason the
 * button already reads.
 */
export function lockedPress(
  view: SidePanelView,
  selectedBuilding: EntityId | null,
  tab: BuildTabId,
  area: Rect,
  target: ButtonTarget,
  button: "left" | "right",
): LockedPress | null {
  if (button !== "left") return null;
  const trainer = trainerOf(view.buildings, selectedBuilding);
  if (trainer) {
    const kind = targeted(trainButtons(area, trainer.kind), target, trainButtonAt);
    const needs = kind ? view.locked.units[kind] : undefined;
    return kind && needs ? { kind, needs } : null;
  }
  if (sellableOf(view, selectedBuilding)) return null;
  const kind = targeted(buildButtons(area, tab), target, buttonAt);
  // Not the one under way: its button shows progress or waits to be placed, whatever has been lost since.
  return kind !== null && buttonState(view, kind) === "locked" ? { kind, needs: view.locked.buildings[kind]! } : null;
}
