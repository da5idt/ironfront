import type { MatchState } from "./state";
import { BUILDING_STATS } from "./tuning";
import type { BuildingKind, PlayerId, UnitKind } from "./types";

// Prerequisites: the Buildings a Player must own before it may start a
// Building or train a Unit of some kind. One table, asked when the Command is
// given and never after, so what is already in production or in a training
// queue finishes whatever is lost meanwhile. Nothing is stored: what is
// locked follows from the Buildings standing, like power.

/**
 * What each kind needs standing, beside what it always needed (the HQ for a
 * Building, its training Building for a Unit). A kind not listed needs nothing more.
 */
export const PREREQUISITES: {
  readonly buildings: Readonly<Partial<Record<BuildingKind, readonly BuildingKind[]>>>;
  readonly units: Readonly<Partial<Record<UnitKind, readonly BuildingKind[]>>>;
} = {
  buildings: { vehicleFactory: ["refinery", "powerPlant"], turret: ["barracks"], hospital: ["barracks"] },
  units: { rocketGunner: ["vehicleFactory"] },
};

/**
 * What a Player cannot start or train now, and the Buildings each still needs,
 * in the table's order. A kind that is not locked is not listed.
 */
export interface LockedView {
  readonly buildings: Readonly<Partial<Record<BuildingKind, readonly BuildingKind[]>>>;
  readonly units: Readonly<Partial<Record<UnitKind, readonly BuildingKind[]>>>;
}

function ownedKinds(m: MatchState, player: PlayerId): Set<BuildingKind> {
  const kinds = new Set<BuildingKind>();
  for (const b of m.buildings.values()) if (b.owner === player) kinds.add(b.kind);
  return kinds;
}

/** The entries of one half of the table that still lack something, each with what it lacks. */
function lockedOf<K extends string>(
  needs: Readonly<Partial<Record<K, readonly BuildingKind[]>>>,
  owned: ReadonlySet<BuildingKind>,
): Partial<Record<K, readonly BuildingKind[]>> {
  const locked: Partial<Record<K, readonly BuildingKind[]>> = {};
  for (const kind of Object.keys(needs) as K[]) {
    const missing = needs[kind]!.filter((need) => !owned.has(need));
    if (missing.length > 0) locked[kind] = missing;
  }
  return locked;
}

export function lockedView(m: MatchState, player: PlayerId): LockedView {
  const owned = ownedKinds(m, player);
  return { buildings: lockedOf(PREREQUISITES.buildings, owned), units: lockedOf(PREREQUISITES.units, owned) };
}

/** Why a Command for a locked kind is rejected: every Building still missing, by name. */
function reasonFor(missing: readonly BuildingKind[]): string {
  return `needs ${missing.map((kind) => `a ${BUILDING_STATS[kind].name}`).join(" and ")}`;
}

/**
 * The reason a start-building Command for this kind is rejected as locked, or
 * null when the Player owns all it needs. It depends on the Player's own
 * Buildings only, so the answer tells nothing of the other Player.
 */
export function lockedBuildingReason(m: MatchState, player: PlayerId, kind: BuildingKind): string | null {
  const missing = lockedView(m, player).buildings[kind];
  return missing ? reasonFor(missing) : null;
}

/** The same for a train Command. */
export function lockedUnitReason(m: MatchState, player: PlayerId, kind: UnitKind): string | null {
  const missing = lockedView(m, player).units[kind];
  return missing ? reasonFor(missing) : null;
}
