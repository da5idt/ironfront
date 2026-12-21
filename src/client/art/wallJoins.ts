import type { BuildingKind, BuildingView, EntityId } from "../../sim";
import { joinsNeighbours, type WallSide } from "./buildingArt";

// Which sides each Wall joins, worked out from the Buildings a view lists.
// Pure, so it is unit tested; the Building painter asks once a frame. It goes
// by the view alone, so a Fogged Wall joins what the Player last saw beside it.

/** The sides of a Cell, as the bits of a Wall piece's number. */
export const JOIN = { north: 1, east: 2, south: 4, west: 8 } as const satisfies Record<string, WallSide>;

const SIDES: readonly { readonly side: WallSide; readonly dx: number; readonly dy: number }[] = [
  { side: JOIN.north, dx: 0, dy: -1 },
  { side: JOIN.east, dx: 1, dy: 0 },
  { side: JOIN.south, dx: 0, dy: 1 },
  { side: JOIN.west, dx: -1, dy: 0 },
];

/** What the rule reads of a Building: every joining kind takes one Cell, so its place is its Cell. */
type Placed = Pick<BuildingView, "id" | "owner" | "x" | "y"> & { readonly kind: BuildingKind };

/**
 * For each Building of a joining kind, the piece number to draw it with: the
 * sides on which a Building of the same kind and Player stands in the Cell
 * touching its own. Other Buildings are not in the result.
 */
export function joinsOf(buildings: readonly Placed[]): Map<EntityId, number> {
  const at = new Map<string, Placed>();
  for (const b of buildings) if (joinsNeighbours(b.kind)) at.set(`${b.x},${b.y}`, b);
  const joins = new Map<EntityId, number>();
  for (const b of at.values()) {
    let sides = 0;
    for (const { side, dx, dy } of SIDES) {
      const beside = at.get(`${b.x + dx},${b.y + dy}`);
      if (beside && beside.owner === b.owner && beside.kind === b.kind) sides |= side;
    }
    joins.set(b.id, sides);
  }
  return joins;
}
