import { BUILDING_STATS, type BuildingKind } from "../sim";

// What a locked build or train button reads: the Buildings it still needs,
// by name, as the Player view's locked list gives them. Pure, and shared by
// the two menus so both say it the same way.

/**
 * The reason as a button's lines of hint, one Building to a line: the text
 * column beside the picture is narrow, and the table names two at most.
 */
export function needsLines(missing: readonly BuildingKind[]): string[] {
  return missing.map((kind, i) => `${i === 0 ? "Needs" : "and"} ${BUILDING_STATS[kind].name}`);
}
