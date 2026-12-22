import { type BuildingKind, needsParts } from "../sim";
import { BUTTON_LOCKED } from "./palette";

// What a locked build or train button reads and how it is drawn: the
// Buildings it still needs, by name, as the Player view's locked list gives
// them. Pure, and shared by the two menus so both say and show it the same way.

/**
 * The reason as a button's lines of hint, one Building to a line: the text
 * column beside the picture is narrow, and the table names two at most. The
 * words are the Simulation's, the ones a rejected Command gives.
 */
export function needsLines(missing: readonly BuildingKind[]): string[] {
  return needsParts(missing).map((part, i) => (i === 0 ? part.charAt(0).toUpperCase() + part.slice(1) : part));
}

/** Where a locked button's drawing departs from any other button's. */
export interface LockedLook {
  /** What it reads in place of its hints. */
  readonly reason: string[];
  /** Its frame while it is the locked button just pressed; null for the frame every button has. */
  readonly edge: { readonly colour: string; readonly thick: number } | null;
}

/** A locked button's look: `missing` is what the view says it still needs, `justPressed` whether it is the one a press just landed on. */
export function lockedLook(missing: readonly BuildingKind[], justPressed: boolean): LockedLook {
  return { reason: needsLines(missing), edge: justPressed ? { colour: BUTTON_LOCKED, thick: 2 } : null };
}
