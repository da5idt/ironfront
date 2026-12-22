import type { BuildingKind, CellPos, EntityId, UnitKind } from "./types";

/**
 * Every order a Player can give. The person playing and the Computer Opponent
 * use exactly this set. Commands are plain data so they can be logged and replayed.
 */
export type Command =
  | { readonly type: "move"; readonly unitIds: readonly EntityId[]; readonly target: CellPos }
  /** Attack-move: walk to the Cell and fight any enemy that comes into weapon range on the way. */
  | { readonly type: "attackMove"; readonly unitIds: readonly EntityId[]; readonly target: CellPos }
  | { readonly type: "attack"; readonly unitIds: readonly EntityId[]; readonly targetId: EntityId }
  /** Tend: support Units walk to one own Unit or Building and restore its health; those that cannot help it stay as they are. */
  | { readonly type: "tend"; readonly unitIds: readonly EntityId[]; readonly targetId: EntityId }
  /** Board: Infantry walk to one own Troop Carrier and get in when beside it, while it has room; Vehicles stay as they are. */
  | { readonly type: "board"; readonly unitIds: readonly EntityId[]; readonly targetId: EntityId }
  /** Unload: every Passenger of the Troop Carriers named gets out onto a free Cell beside it; those with no free Cell stay inside. */
  | { readonly type: "unload"; readonly unitIds: readonly EntityId[] }
  | { readonly type: "harvest"; readonly unitIds: readonly EntityId[]; readonly target: CellPos }
  | { readonly type: "stop"; readonly unitIds: readonly EntityId[] }
  | { readonly type: "setRallyPoint"; readonly buildingId: EntityId; readonly target: CellPos }
  | { readonly type: "startBuilding"; readonly kind: BuildingKind }
  | { readonly type: "cancelBuilding" }
  /**
   * Places the finished Building with its top-left Cell at `at`. For a kind laid in lines (the Wall), `to` is where
   * the line ends: it runs along the longer of the row or column from `at`, each Wall after the first is paid for
   * as it is placed, and it stops at the first Cell that cannot take one or cannot be paid for. All of it is decided
   * from the Player's view. Where a Building that Player could not see is in the way, the Command is accepted all
   * the same and that one Building is a blocked placement: not placed, its cost back, the Walls after it laid.
   */
  | { readonly type: "placeBuilding"; readonly at: CellPos; readonly to?: CellPos }
  | { readonly type: "train"; readonly buildingId: EntityId; readonly kind: UnitKind }
  | { readonly type: "cancelTraining"; readonly buildingId: EntityId }
  /** Sell: one own Building other than the HQ is gone at once, and half its cost comes back as Credits. */
  | { readonly type: "sell"; readonly buildingId: EntityId };

export type CommandType = Command["type"];
export type CommandOf<T extends CommandType> = Extract<Command, { type: T }>;

/** Rejected Commands leave the Match unchanged. */
export type CommandResult = { readonly ok: true } | { readonly ok: false; readonly reason: string };

export const OK: CommandResult = { ok: true };
export function reject(reason: string): CommandResult {
  return { ok: false, reason };
}
