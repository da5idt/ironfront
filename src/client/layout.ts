import { TRAINS } from "../sim";
import { LONGEST_TAB } from "./buildTabs";
import type { Size } from "./camera";

// Screen layout shared by the renderer and input: a side panel on the left,
// with the minimap at the top, the power line under it, the build/train buttons
// below that and the sound strip at the bottom, and the Map view filling the rest. The Map view does not start at x 0, so screen
// points go through toMapView before any camera maths. On a short window the
// minimap gives up a few pixels first, then the sound strip steps down.

export const PANEL_WIDTH = 220;
/** How close to a screen edge the mouse must be, over the Map view, to scroll, in pixels. */
export const EDGE_PX = 16;
export const MINIMAP_MARGIN = 10;
/**
 * The panel's outer left strip that still scrolls left, so the far left of the
 * screen keeps edge-scrolling. Narrower than the margin round the buttons, so
 * using the menu never scrolls the Map.
 */
export const PANEL_EDGE_SCROLL_PX = 4;
/** Room at the bottom of the panel for the sound settings: a heading, a row per channel and the mute-all button. */
export const SOUND_STRIP_HEIGHT = 128;
/** The strip cut down to its mute-all button, for a window too short for all of it. */
export const SOUND_STRIP_COMPACT_HEIGHT = 34;
/** Room under the minimap for the power line: one line of text beside a small bar. */
export const POWER_READOUT_HEIGHT = 22;
/** Room above a menu's buttons for its heading, or for the build menu's tab row in its place. */
export const BUTTONS_HEADER = 22;
/** The gap between buttons squeezed for room: enough to tell them apart. */
export const TIGHT_BUTTON_GAP = 4;
/** A button just tall enough for a name, a key with a cost and a progress bar, clear of each other. */
export const LEAST_BUTTON_HEIGHT = 42;
/** A button just tall enough for a line of hint as well, between the cost and the bar. */
export const HINT_BUTTON_HEIGHT = 52;
/**
 * The most buttons a selected Building's menu has, read off what each
 * Building trains; the menu ends with its Sell button, which counts as one
 * more. Every such menu's buttons are sized as if it had this many, so they do
 * not change size from one Building to the next. The build menu is sized by
 * its own longest tab (buildTabs.ts).
 */
export const TRAIN_MENU_SLOTS = Math.max(...Object.values(TRAINS).map((kinds) => kinds.length + 1));

/**
 * The room a menu of `buttons` buttons uses with each `buttonHeight` tall: its
 * heading or tab row, and the buttons with tight gaps. At the least height a
 * button is held to unless told otherwise.
 */
export function menuRoomNeeded(buttons: number, buttonHeight: number = LEAST_BUTTON_HEIGHT): number {
  return BUTTONS_HEADER + buttons * buttonHeight + Math.max(0, buttons - 1) * TIGHT_BUTTON_GAP;
}

/**
 * The room the layout plans for under the power line, whichever menu shows:
 * the longest build tab with a line of hint on every button, and no less than
 * the longest train menu needs at the least height. The minimap and then the
 * sound strip give way before the menu gets less than this.
 */
export const WANTED_MENU_ROOM = Math.max(menuRoomNeeded(LONGEST_TAB, HINT_BUTTON_HEIGHT), menuRoomNeeded(TRAIN_MENU_SLOTS));
/**
 * The most the minimap's side gives up to a window a little too short for the
 * menu and the sound strip: little enough that the Map still reads on it.
 */
export const MINIMAP_MOST_GIVEN = 16;

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface Layout {
  /** Where the Map is drawn. The camera's screen size is this rect's size. */
  readonly mapView: Rect;
  readonly panel: Rect;
  /** Square minimap at the top of the panel, a little smaller on a short window. */
  readonly minimap: Rect;
  /** The power line, between the minimap and the buttons, whichever menu shows. */
  readonly power: Rect;
  /** Space for buttons, below the power line and above the sound strip. */
  readonly buttons: Rect;
  /** The sound settings, at the bottom of the panel: all of them, only mute-all, or (height 0) nothing, as the window's height allows. */
  readonly soundStrip: Rect;
}

export function computeLayout(screen: Size): Layout {
  const panelWidth = Math.min(PANEL_WIDTH, Math.max(0, screen.width - 200));
  const panel = { x: 0, y: 0, width: panelWidth, height: screen.height };
  const inside = Math.max(0, panelWidth - MINIMAP_MARGIN * 2);
  // Under the whole minimap and the power line, down to the window's end.
  const below = Math.max(0, screen.height - (MINIMAP_MARGIN + inside + MINIMAP_MARGIN + POWER_READOUT_HEIGHT));
  // On a window too short for everything the minimap gives a little first, then the sound strip gives way, as its
  // M key works without it: down to its mute-all button, then to nothing. Each step is taken only if the menu then
  // has the room it wants, whichever menu is showing, so neither comes and goes from menu to menu.
  const fit = [SOUND_STRIP_HEIGHT, SOUND_STRIP_COMPACT_HEIGHT, 0]
    .map((strip) => ({ strip, given: Math.max(0, WANTED_MENU_ROOM - (below - strip)) }))
    .find(({ given }) => given <= Math.min(MINIMAP_MOST_GIVEN, inside));
  // Too short even so: no strip and the whole minimap, and the buttons get what is left.
  const { strip: stripHeight, given } = fit ?? { strip: 0, given: 0 };
  const side = inside - given;
  // Still in the middle of the panel when it is smaller than the panel's inside.
  const minimap = { x: panel.x + Math.floor((panelWidth - side) / 2), y: MINIMAP_MARGIN, width: side, height: side };
  const power = { x: panel.x + MINIMAP_MARGIN, y: minimap.y + side + MINIMAP_MARGIN, width: inside, height: POWER_READOUT_HEIGHT };
  const buttonsTop = power.y + power.height;
  const stripTop = Math.max(buttonsTop, screen.height - stripHeight);
  return {
    mapView: { x: panelWidth, y: 0, width: screen.width - panelWidth, height: screen.height },
    panel,
    minimap,
    power,
    buttons: { x: panel.x, y: buttonsTop, width: panelWidth, height: stripTop - buttonsTop },
    soundStrip: { x: panel.x, y: stripTop, width: panelWidth, height: stripHeight },
  };
}

export function contains(r: Rect, x: number, y: number): boolean {
  return x >= r.x && y >= r.y && x < r.x + r.width && y < r.y + r.height;
}

/** A screen point in the Map view's own pixels, where the camera maths works. */
export function toMapView(layout: Layout, p: { x: number; y: number }): { x: number; y: number } {
  return { x: p.x - layout.mapView.x, y: p.y - layout.mapView.y };
}

/**
 * Which way the mouse edge-scrolls the camera, each axis -1, 0 or 1 (mouse null
 * when outside the window). Only inside the Map view near a screen edge, plus
 * the thin strip at the panel's outer edge: the panel itself never scrolls, as
 * the person playing rests the mouse there to use the menu.
 */
export function edgeScroll(layout: Layout, mouse: { x: number; y: number } | null): { dx: number; dy: number } {
  if (!mouse) return { dx: 0, dy: 0 };
  if (contains(layout.panel, mouse.x, mouse.y)) {
    return { dx: mouse.x < layout.panel.x + PANEL_EDGE_SCROLL_PX ? -1 : 0, dy: 0 };
  }
  const v = layout.mapView;
  if (!contains(v, mouse.x, mouse.y)) return { dx: 0, dy: 0 };
  // Only screen edges count: the Map view's left side borders the panel, so the
  // left test fires only when a narrow window leaves the panel no width.
  const screenRight = v.x + v.width;
  const screenBottom = v.y + v.height;
  let dx = 0;
  let dy = 0;
  if (mouse.x < EDGE_PX) dx -= 1;
  if (mouse.x >= screenRight - EDGE_PX) dx += 1;
  if (mouse.y < EDGE_PX) dy -= 1;
  if (mouse.y >= screenBottom - EDGE_PX) dy += 1;
  return { dx, dy };
}
