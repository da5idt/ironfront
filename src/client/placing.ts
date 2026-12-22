import {
  type BuildingKind,
  canPlaceBuilding,
  type CellPos,
  type Command,
  laidInLines,
  type LineCell,
  planBuildingLine,
  type PlayerView,
} from "../sim";
import { footprintAt } from "./buildPanel";

// Placing a finished Building: one click on its button (or its menu key)
// puts it on the cursor, one click on the Map places it, so no mouse button is
// ever held. Pure, so main.ts only feeds it the Cell under the mouse and acts
// on the outcome. Escape is decided with the other keys in keys.ts.
//
// A kind laid in lines (the Wall) is the one exception: the button goes down on
// the first Cell and comes up on the last, and a click with no drag is a line
// of one. Its preview and its Command come from one rule in the Simulation
// (planBuildingLine), run on the Player's view, so the preview shows nothing
// the view does not.

export interface PlacingPreview {
  readonly kind: BuildingKind;
  /** The footprint's top-left Cell. */
  readonly at: CellPos;
  readonly valid: boolean;
}

export type PlacingOutcome =
  /** Issue the Command and leave placing mode. */
  | { readonly type: "place"; readonly command: Command }
  /** Stay in placing mode; the "can't build there" sound hangs off this outcome. */
  | { readonly type: "cantBuildThere" }
  /** Leave placing mode without ordering anything. */
  | { readonly type: "cancel" };

/** The footprint centred on the Cell under the mouse, and whether the Building fits there. */
export function placingPreview(view: PlayerView, kind: BuildingKind, cell: CellPos): PlacingPreview {
  const at = footprintAt(kind, cell);
  return { kind, at, valid: canPlaceBuilding(view, kind, at) };
}

/** A click on the Map while placing `kind`, with the mouse over `cell`. */
export function placingMapClick(
  view: PlayerView,
  kind: BuildingKind,
  cell: CellPos,
  button: "left" | "right",
): PlacingOutcome {
  if (button === "right") return { type: "cancel" };
  const preview = placingPreview(view, kind, cell);
  return preview.valid
    ? { type: "place", command: { type: "placeBuilding", at: preview.at } }
    : { type: "cantBuildThere" };
}

/** The preview while the mouse button is held on a line: the plain preview of its first Cell, and every Cell of the line. */
export interface PlacingLinePreview extends PlacingPreview {
  /** Each Cell from where the button went down to the Cell under the mouse, with what becomes of it. */
  readonly line: readonly LineCell[];
  /** How many pieces the line places. */
  readonly placed: number;
  /** Credits the line costs beyond the first piece, which is paid for already. */
  readonly cost: number;
}

/** Said at the bottom of the Map view while a Building laid in lines is on the cursor and no button is held. */
export const LINE_PLACING_HINT = "Click to place one Wall, or drag to lay a line";

/** True for a Building placed by holding the mouse button down along a line, not by one click. */
export function placedByDragging(kind: BuildingKind): boolean {
  return laidInLines(kind);
}

/** The line from the Cell where the button went down to the Cell under the mouse, as the Command would lay it. */
export function placingLinePreview(view: PlayerView, kind: BuildingKind, from: CellPos, cell: CellPos): PlacingLinePreview {
  const plan = planBuildingLine(view, kind, from, cell);
  return { kind, at: from, valid: plan.placed > 0, line: plan.cells, placed: plan.placed, cost: plan.cost };
}

/** The mouse button let go over `cell`, having gone down on `from`. The Command names both Cells; the Simulation lays the line. */
export function placingLineRelease(view: PlayerView, kind: BuildingKind, from: CellPos, cell: CellPos): PlacingOutcome {
  return placingLinePreview(view, kind, from, cell).valid
    ? { type: "place", command: { type: "placeBuilding", at: from, to: cell } }
    : { type: "cantBuildThere" };
}

/** The words shown with a line: how many Walls it places, what they cost, and why it is shorter than the drag when it is. */
export function lineHint(preview: PlacingLinePreview): string {
  const { line, placed, cost } = preview;
  if (placed === 0) return "Can't build there";
  const price = cost === 0 ? "already paid for" : `${cost} Credits more`;
  if (placed === line.length) return `${placed} ${placed === 1 ? "Wall" : "Walls"}: ${price}`;
  const why = line[placed]!.state === "unaffordable" ? "not enough Credits for the rest" : "the way is blocked";
  return `${placed} of ${line.length} Walls: ${price} (${why})`;
}

/** Said at the bottom of the Map view when a placement the view allowed was blocked by a Building the Player could not see. */
export const BLOCKED_PLACEMENT_HINT = "Something is in the way";

/** How long it stays up, in seconds of play: long enough to read after looking back from the side panel. */
export const BLOCKED_PLACEMENT_HINT_SECONDS = 4;

/**
 * The Tick of a blocked placement in the view that the person has not been
 * told of, or null. `toldTick` is the Tick of the last one told (null for
 * none): the views of two Ticks list each, and it is said once.
 */
export function blockedPlacementNews(view: PlayerView, toldTick: number | null): number | null {
  let newest: number | null = null;
  for (const b of view.blockedPlacements) if (newest === null || b.tick > newest) newest = b.tick;
  return newest !== null && (toldTick === null || newest > toldTick) ? newest : null;
}
