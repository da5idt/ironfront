import { HQ_BUILDS, TRAINS } from "../sim";
import type { Size } from "./camera";

// Screen layout shared by the renderer and input: a side panel on the left,
// with the minimap at the top, the power line under it, the build/train buttons
// below that and the sound strip at the bottom, and the Map view filling the rest. The Map view does not start at x 0, so screen
// points go through toMapView before any camera maths.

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
/** Room above a menu's buttons for its heading. */
export const BUTTONS_HEADER = 20;
/** The gap between buttons squeezed for room: enough to tell them apart. */
export const TIGHT_BUTTON_GAP = 4;
/** A button just tall enough for a name, a key with a cost and a progress bar, clear of each other. */
export const LEAST_BUTTON_HEIGHT = 42;
/**
 * The most buttons a menu has, read off what the HQ builds and what each
 * Building trains, so a longer menu makes room for itself. A selected
 * Building's menu ends with its Sell button, which counts as one more. Every
 * menu's buttons are sized as if it had this many, so they do not change size
 * from menu to menu.
 */
export const MENU_SLOTS = Math.max(HQ_BUILDS.length, ...Object.values(TRAINS).map((kinds) => kinds.length + 1));

/**
 * The least room a menu of `buttons` buttons can use: its heading, and the
 * buttons at their least height with tight gaps. The sound strip gives way
 * before the buttons get less than this.
 */
export function menuRoomNeeded(buttons: number): number {
  return BUTTONS_HEADER + buttons * LEAST_BUTTON_HEIGHT + Math.max(0, buttons - 1) * TIGHT_BUTTON_GAP;
}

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
  /** Square minimap at the top of the panel. */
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
  const side = Math.max(0, panelWidth - MINIMAP_MARGIN * 2);
  const minimap = { x: panel.x + MINIMAP_MARGIN, y: MINIMAP_MARGIN, width: side, height: side };
  const power = { x: minimap.x, y: minimap.y + minimap.height + MINIMAP_MARGIN, width: side, height: POWER_READOUT_HEIGHT };
  const buttonsTop = power.y + power.height;
  // On a window too short for everything the sound strip gives way first, as its M key works without it:
  // down to its mute-all button, then to nothing. Only after that do the buttons go below their least size.
  const below = Math.max(0, screen.height - buttonsTop);
  // Room for the longest menu, whichever one is showing, so the strip does not come and go from menu to menu.
  const menuRoom = menuRoomNeeded(MENU_SLOTS);
  const stripHeight =
    [SOUND_STRIP_HEIGHT, SOUND_STRIP_COMPACT_HEIGHT].find((height) => below - height >= menuRoom) ?? 0;
  const stripTop = buttonsTop + below - stripHeight;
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
