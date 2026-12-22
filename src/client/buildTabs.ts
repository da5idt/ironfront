import type { BuildingKind, ProductionView } from "../sim";

// The build tabs: the HQ's build buttons split in two, so a tab's buttons fit
// the side panel with their hints on a short window. Which Building is on
// which tab is a matter of the panel alone: the Simulation knows no tabs, and
// buildTabs.test.ts holds this list to everything the HQ builds.

export type BuildTabId = "base" | "defence";

export interface BuildTab {
  readonly id: BuildTabId;
  /** As the tab reads on screen. */
  readonly name: string;
  /** Its Buildings in the order of their buttons, top to bottom. */
  readonly kinds: readonly BuildingKind[];
}

export const BUILD_TABS: readonly BuildTab[] = [
  { id: "base", name: "Base", kinds: ["refinery", "powerPlant", "barracks", "vehicleFactory", "hospital"] },
  { id: "defence", name: "Defence", kinds: ["turret", "wall"] },
];

/** The tab on show when a Match starts: the first Buildings of every opening are on it. */
export const FIRST_TAB: BuildTabId = "base";

/** The most buttons a tab has. Every tab's buttons are sized as if it had this many, so they do not change size from tab to tab. */
export const LONGEST_TAB = Math.max(...BUILD_TABS.map((tab) => tab.kinds.length));

export function tabKinds(id: BuildTabId): readonly BuildingKind[] {
  return BUILD_TABS.find((tab) => tab.id === id)?.kinds ?? [];
}

/** The tab a Building's button is on, or null for one the HQ does not build. */
export function tabOf(kind: BuildingKind): BuildTabId | null {
  return BUILD_TABS.find((tab) => tab.kinds.includes(kind))?.id ?? null;
}

/** The tab after this one, and the first after the last: what the Tab key shows next. */
export function nextTab(id: BuildTabId): BuildTabId {
  const index = BUILD_TABS.findIndex((tab) => tab.id === id);
  return BUILD_TABS[(index + 1) % BUILD_TABS.length]!.id;
}

/**
 * The tab to mark: the one holding the Building that is ready to place, when
 * that tab is not the one on show. On the tab on show the button itself says
 * so. Read off the HQ's production, so the mark goes by itself when the
 * Building is placed or cancelled.
 */
export function readyTab(production: ProductionView | null, shown: BuildTabId): BuildTabId | null {
  if (!production?.ready) return null;
  const tab = tabOf(production.kind);
  return tab === shown ? null : tab;
}
