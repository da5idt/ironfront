import { BUILDING_STATS, type BuildingKind, type CellPos, type Command, type PlayerView } from "../sim";
import { BUILD_TABS, type BuildTabId, LONGEST_TAB, tabKinds } from "./buildTabs";
import { BUTTONS_HEADER, contains, type Rect, TIGHT_BUTTON_GAP } from "./layout";

// The HQ's build buttons in the side panel, a tab of them at a time: where
// the tabs and the buttons are, what state each button is in and what a click
// on one means. Pure, so the rules are unit tested; the renderer draws from
// the same functions and main.ts acts on the result.

/** A build or train button at full size: tall enough for a 3 by 3 Cell Building's picture at twice its art size. */
export const BUILD_BUTTON_HEIGHT = 80;
export const BUTTON_GAP = 6;
export const BUTTON_MARGIN = 10;
// The heading's room is the layout's to know, as it reckons the menu's least room; the painters read it from here with the other button sizes.
export { BUTTONS_HEADER };

export interface BuildButton {
  readonly kind: BuildingKind;
  readonly rect: Rect;
}

/**
 * What a build button shows. "locked", "unaffordable" and "busy" are greyed
 * out; "locked" is for a Building that needs another to stand first.
 */
export type ButtonState = "available" | "locked" | "unaffordable" | "busy" | "building" | "ready";

/** What the panel reads from a PlayerView. */
export type PanelView = Pick<PlayerView, "credits" | "production" | "locked">;

export type PanelAction =
  | { readonly type: "command"; readonly command: Command }
  /** Enter placement mode for the finished Building. */
  | { readonly type: "place"; readonly kind: BuildingKind };

/**
 * Where a menu's first `count` buttons go in `area`, top to bottom, sized as
 * if the menu had `slots` of them (the most its kind of menu ever has). Full
 * size where the area has room for that many; in a shorter one (a short window
 * leaves little between the minimap and the sound strip) the gaps and then
 * the buttons shrink, so the last button always ends inside the area.
 */
export function menuButtonRects(area: Rect, count: number, slots: number): Rect[] {
  const room = Math.max(0, area.height - BUTTONS_HEADER);
  const heightWith = (gap: number): number => Math.floor((room - (slots - 1) * gap) / slots);
  const roomy = heightWith(BUTTON_GAP) >= BUILD_BUTTON_HEIGHT;
  const height = roomy ? BUILD_BUTTON_HEIGHT : Math.max(0, heightWith(TIGHT_BUTTON_GAP));
  // With no room at all the buttons are nothing, stacked at the area's end: gaps alone would still run past it.
  const gap = roomy ? BUTTON_GAP : height > 0 ? TIGHT_BUTTON_GAP : 0;
  const top = area.y + Math.min(BUTTONS_HEADER, Math.max(0, area.height));
  return Array.from({ length: count }, (_, i) => ({
    x: area.x + BUTTON_MARGIN,
    y: top + i * (height + gap),
    width: Math.max(0, area.width - BUTTON_MARGIN * 2),
    height,
  }));
}

/** The buttons of the build tab on show. */
export function buildButtons(area: Rect, tab: BuildTabId): BuildButton[] {
  const kinds = tabKinds(tab);
  const rects = menuButtonRects(area, kinds.length, LONGEST_TAB);
  return kinds.map((kind, i) => ({ kind, rect: rects[i]! }));
}

export function buttonAt(buttons: readonly BuildButton[], x: number, y: number): BuildingKind | null {
  return buttons.find((b) => contains(b.rect, x, y))?.kind ?? null;
}

/** Clear room under the tabs, so the top button's frame does not run into them. */
const TAB_ROW_GAP = 2;
const TAB_GAP = 2;
/** Room at the row's right end for the badge that names the key: wider than a letter's badge, for a word. */
const TAB_KEY_BADGE_WIDTH = 28;
const TAB_KEY_BADGE_HEIGHT = 16;
const TAB_KEY_BADGE_GAP = 4;

/** The tab row's height in `area`: the heading's room less the gap, and nothing in an area with no room. */
function tabRowHeight(area: Rect): number {
  return Math.max(0, Math.min(BUTTONS_HEADER, area.height) - TAB_ROW_GAP);
}

/** Where the Tab key's badge goes: at the right end of the tab row, level with the tabs' middle. */
export function tabKeyBadge(area: Rect): Rect {
  const height = Math.min(TAB_KEY_BADGE_HEIGHT, tabRowHeight(area));
  return {
    x: area.x + area.width - BUTTON_MARGIN - TAB_KEY_BADGE_WIDTH,
    y: area.y + Math.floor((tabRowHeight(area) - height) / 2),
    width: TAB_KEY_BADGE_WIDTH,
    height,
  };
}

export interface BuildTabRect {
  readonly id: BuildTabId;
  readonly name: string;
  readonly rect: Rect;
}

/** The build tabs, side by side where another menu has its heading, each as wide as the next. */
export function buildTabRects(area: Rect): BuildTabRect[] {
  const count = BUILD_TABS.length;
  const room = area.width - BUTTON_MARGIN * 2 - TAB_KEY_BADGE_WIDTH - TAB_KEY_BADGE_GAP;
  const width = Math.max(0, Math.floor((room - (count - 1) * TAB_GAP) / count));
  return BUILD_TABS.map((tab, i) => ({
    id: tab.id,
    name: tab.name,
    rect: { x: area.x + BUTTON_MARGIN + i * (width + TAB_GAP), y: area.y, width, height: tabRowHeight(area) },
  }));
}

/** The tab under a point, or null. */
export function tabAt(area: Rect, x: number, y: number): BuildTabId | null {
  return buildTabRects(area).find((tab) => contains(tab.rect, x, y))?.id ?? null;
}

export function buttonState(view: PanelView, kind: BuildingKind): ButtonState {
  const p = view.production;
  // The one under way first: it is finished and placed even if what it needed has gone since.
  if (p?.kind === kind) return p.ready ? "ready" : "building";
  // Then locked, ahead of a busy HQ and of Credits: those pass by themselves, and this is the one the person must act on.
  if (kind in view.locked.buildings) return "locked";
  if (p) return "busy";
  return view.credits >= BUILDING_STATS[kind].cost ? "available" : "unaffordable";
}

/**
 * What the button shows: its state, or "placing" on the finished Building's
 * button while the person is picking its spot, so placing mode shows even
 * with the mouse still over the panel.
 */
export function buttonLook(view: PanelView, kind: BuildingKind, placing: BuildingKind | null): ButtonState | "placing" {
  const state = buttonState(view, kind);
  return state === "ready" && placing === kind ? "placing" : state;
}

/** Left-click starts or places; right-click cancels the one in progress or waiting. A left-click on the one in progress does nothing, so a second click on a button just pressed cannot throw the Building away. */
export function panelClick(view: PanelView, kind: BuildingKind, button: "left" | "right"): PanelAction | null {
  switch (buttonState(view, kind)) {
    case "available":
      return button === "left" ? { type: "command", command: { type: "startBuilding", kind } } : null;
    case "building":
      return button === "right" ? { type: "command", command: { type: "cancelBuilding" } } : null;
    case "ready":
      return button === "left" ? { type: "place", kind } : { type: "command", command: { type: "cancelBuilding" } };
    case "locked":
    case "unaffordable":
    case "busy":
      return null;
  }
}

/** The footprint's top-left Cell when the mouse is over `cell`, so the preview sits centred on the pointer. */
export function footprintAt(kind: BuildingKind, cell: CellPos): CellPos {
  const { width, height } = BUILDING_STATS[kind];
  return { x: cell.x - Math.floor(width / 2), y: cell.y - Math.floor(height / 2) };
}
