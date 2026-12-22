import { BUILD_TABS } from "./buildTabs";
import type { Size } from "./camera";
import { FIRST_GROUP, LAST_GROUP } from "./controlGroups";
import { HELP_KEY_LABEL, TAB_KEY_LABEL } from "./keys";
import type { Rect } from "./layout";

// The help screen: every key and what the mouse does, shown over the game.
// Pure, so what it lists and where each line sits are unit tested; the painter
// draws from it and main.ts opens, closes and scrolls it. The key lines are
// checked against the key table in keys.ts by help.test.ts, so the two stay in
// step. In a window too short for all of it the lists scroll under the title.

/** One line as it is listed: what to press or do, and what that does. */
export interface HelpLine {
  readonly keys: string;
  readonly does: string;
}

/** One line of the key list, with the key codes it explains, as keys.ts names them. */
export interface KeyHelp extends HelpLine {
  readonly codes: readonly string[];
}

/** The Control Group keys, from the same first and last group the key table uses. */
const GROUP_CODES = Array.from({ length: LAST_GROUP - FIRST_GROUP + 1 }, (_, i) => `Digit${FIRST_GROUP + i}`);
const GROUP_KEYS = `${FIRST_GROUP} to ${LAST_GROUP}`;

export const KEY_HELP: readonly KeyHelp[] = [
  {
    codes: ["KeyZ", "KeyX", "KeyC", "KeyV", "KeyB", "KeyN"],
    keys: "Z X C V B N",
    does: "Press the side panel's buttons on show, top to bottom.",
  },
  { codes: ["Tab"], keys: TAB_KEY_LABEL, does: `Show the other build tab: ${BUILD_TABS.map((tab) => tab.name).join(" or ")}.` },
  { codes: GROUP_CODES, keys: GROUP_KEYS, does: "Select a Control Group. Twice quickly: look at it." },
  { codes: GROUP_CODES, keys: `Shift + ${GROUP_KEYS}`, does: "Save the selected Units as that Control Group." },
  { codes: ["KeyA"], keys: "A, then left-click", does: "Attack-move there, fighting enemies on the way." },
  { codes: ["KeyS"], keys: "S", does: "Stop the selected Units." },
  { codes: ["KeyU"], keys: "U", does: "Unload the selected Troop Carriers." },
  { codes: ["Delete", "Backspace"], keys: "Delete or Backspace", does: "Sell the selected Building for half its cost." },
  { codes: ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"], keys: "Arrow keys", does: "Scroll the Map, or this help." },
  { codes: ["Equal", "NumpadAdd", "Minus", "NumpadSubtract"], keys: "+ and -", does: "Zoom in and out." },
  { codes: ["KeyP"], keys: "P", does: "Pause." },
  { codes: ["Escape"], keys: "Esc", does: "Back out of placing or an Attack-move, or pause." },
  { codes: ["KeyM"], keys: "M", does: "Mute all sound." },
  { codes: ["KeyH"], keys: HELP_KEY_LABEL, does: "Show or hide this help." },
];

const MOUSE_HELP: readonly HelpLine[] = [
  { keys: "Left-click your Unit", does: "Select it. Shift adds or takes away." },
  { keys: "Drag a box", does: "Select your Units inside it." },
  { keys: "Double-click your Unit", does: "Select your Units of that kind on screen." },
  { keys: "Left-click your Building", does: "Select it, to train Units there or sell it." },
  { keys: "Right-click the ground", does: "Move the selected Units there." },
  { keys: "The same, with a Building selected", does: "Set its rally point there." },
  { keys: "Right-click an enemy", does: "Attack it. Nothing fires at a Wall unless told to." },
  { keys: "Right-click Ore", does: "Send the selected Harvesters to harvest it." },
  { keys: "Right-click your hurt Unit or Building", does: "The selected Medics or Mechanics Tend it." },
  { keys: "Right-click your Troop Carrier", does: "The selected Infantry Board it." },
  { keys: "Drag with a Wall on the cursor", does: "Lay a straight line of Walls." },
  { keys: "Click or drag on the minimap", does: "Look at that part of the Map." },
  { keys: "Mouse wheel over the Map", does: "Zoom in or out." },
  { keys: "Mouse at a screen edge", does: "Scroll the Map." },
];

/** The lists the help screen shows. `keysShare` is how much of a list's width its left column takes: clicks need more words than keys. */
export const HELP_SECTIONS: readonly {
  readonly heading: string;
  readonly keysShare: number;
  readonly rows: readonly HelpLine[];
}[] = [
  { heading: "Keys", keysShare: 0.32, rows: KEY_HELP },
  { heading: "Mouse", keysShare: 0.5, rows: MOUSE_HELP },
];

/**
 * Rules worth a line that no key or click stands for, shown under the lists,
 * one line each. Kept short: a line is squeezed to the panel's width.
 */
export const HELP_NOTES: readonly string[] = [
  "Power: the HQ and each Power Plant supply it, most other Buildings draw it. Short of power (draw above supply), building, training and Turrets run at half speed.",
  "Prerequisites: a greyed button that reads Needs and a Building's name is locked until you have that Building.",
];

/** Shown where the person will look for it: under Paused, and over the Map as play starts. */
export const HELP_HINT = `Press ${HELP_KEY_LABEL} for help`;
/** How long the hint stays over the Map at the start of play: long enough to read, gone before the first fight. */
export const HELP_HINT_SECONDS = 20;

/** The hint while play is young, null after. `playSeconds` is time played since the page loaded, so a restart does not bring it back. */
export function helpHint(playSeconds: number): string | null {
  return playSeconds < HELP_HINT_SECONDS ? HELP_HINT : null;
}

export interface HelpScreen {
  readonly title: string;
  readonly closeHint: string;
  /** How to scroll, when there is more than the body shows at once; null when everything fits. */
  readonly scrollHint: string | null;
  readonly panel: Rect;
  /** The row the title and the close hint share, at the top of the panel. It stays put when the rest scrolls. */
  readonly titleRow: Rect;
  /** The part of the panel the lists and notes show through: what is outside it is not drawn. */
  readonly body: Rect;
  /** How far down the lists are scrolled, in pixels, and the farthest they go; both 0 when everything fits. */
  readonly scroll: number;
  readonly maxScroll: number;
  /** The bar at the body's right that shows where the scroll is; null when everything fits. */
  readonly scrollBar: Rect | null;
  readonly rowHeight: number;
  readonly fontPx: number;
  /** The lists, placed as scrolled: a rect may lie outside the body. */
  readonly sections: readonly {
    readonly heading: { readonly text: string; readonly rect: Rect };
    /** Width of the left column, where a line's key or click is written. */
    readonly keysWidth: number;
    readonly rows: readonly (HelpLine & { readonly rect: Rect })[];
  }[];
  /** The notes under the lists, each on a line as wide as the panel's inside. */
  readonly notes: readonly { readonly text: string; readonly rect: Rect }[];
}

/** The least room left between the panel and the screen's edges. */
const MARGIN = 16;
const PAD = 20;
const TITLE_HEIGHT = 44;
const HEADING_HEIGHT = 28;
const COLUMN_GAP = 32;
/** Between one list and the next when they are stacked. */
const STACK_GAP = 10;
/** Between the lists and the notes under them. */
const NOTES_GAP = 8;
const MAX_WIDTH = 1180;
/** A panel narrower than this stacks the two lists: side by side, their lines would not fit their words. */
const SIDE_BY_SIDE_FROM = 820;
/** Lines are as tall as the window allows between these; the least still holds the text at its full size, and a window too short for that scrolls. */
const MOST_ROW_HEIGHT = 24;
const LEAST_ROW_HEIGHT = 20;
/** How much taller a line is than its text. */
const ROW_LEADING = 5;
const MOST_FONT_PX = 14;
const SCROLL_BAR_WIDTH = 4;
/** The bar is never shorter than this, so it can be seen however long the lists get. */
const LEAST_SCROLL_BAR = 24;
/** Lines one press of an arrow key scrolls. */
const KEY_SCROLL_ROWS = 3;

/**
 * Where everything on the help screen goes: a panel in the middle of the
 * screen with the two lists side by side, or one under the other in a narrow
 * window. Lines shrink to fit a short window, down to the least that holds
 * the text at full size; below that the panel is as tall as the window allows
 * and the lists scroll under the title row. `scroll` is how far down they are
 * wanted, in pixels; it is held between the top and the end.
 */
export function helpScreen(screen: Size, scroll: number): HelpScreen {
  const width = Math.max(0, Math.min(MAX_WIDTH, screen.width - MARGIN * 2));
  const sideBySide = width >= SIDE_BY_SIDE_FROM;
  const columns = sideBySide ? HELP_SECTIONS.length : 1;
  const lengths = HELP_SECTIONS.map((section) => section.rows.length);
  const listRows = sideBySide ? Math.max(...lengths) : lengths.reduce((sum, n) => sum + n, 0);
  // A note is a line like any other, so it shrinks with them on a short window.
  const rowsDown = listRows + HELP_NOTES.length;
  const stacked = sideBySide ? 1 : HELP_SECTIONS.length;
  const notesGap = HELP_NOTES.length > 0 ? NOTES_GAP : 0;
  /** What scrolls, less its lines: the headings and the gaps. */
  const bodyFixed = stacked * HEADING_HEIGHT + (stacked - 1) * STACK_GAP + notesGap;
  const frame = PAD * 2 + TITLE_HEIGHT;
  const most = Math.max(0, screen.height - MARGIN * 2);
  const fits = Math.floor((most - frame - bodyFixed) / rowsDown);
  const rowHeight = Math.max(LEAST_ROW_HEIGHT, Math.min(MOST_ROW_HEIGHT, fits));
  const contentHeight = bodyFixed + rowsDown * rowHeight;
  const height = Math.min(frame + contentHeight, Math.max(most, frame));
  const panel = {
    x: Math.max(0, Math.round((screen.width - width) / 2)),
    y: Math.max(0, Math.round((screen.height - height) / 2)),
    width,
    height,
  };
  const body = { x: panel.x + PAD, y: panel.y + PAD + TITLE_HEIGHT, width: Math.max(0, width - PAD * 2), height: height - frame };
  const maxScroll = Math.max(0, contentHeight - body.height);
  const scrolled = Math.max(0, Math.min(maxScroll, Math.round(scroll)));
  const columnWidth = Math.max(0, Math.floor((body.width - (columns - 1) * COLUMN_GAP) / columns));
  const top = body.y - scrolled;
  let stackY = top;
  const sections = HELP_SECTIONS.map((section, index) => {
    const x = body.x + (sideBySide ? index * (columnWidth + COLUMN_GAP) : 0);
    const y = sideBySide ? top : stackY;
    const rowsTop = y + HEADING_HEIGHT;
    stackY = rowsTop + section.rows.length * rowHeight + STACK_GAP;
    return {
      heading: { text: section.heading, rect: { x, y, width: columnWidth, height: HEADING_HEIGHT } },
      keysWidth: Math.round(columnWidth * section.keysShare),
      rows: section.rows.map((row, i) => ({
        keys: row.keys,
        does: row.does,
        rect: { x, y: rowsTop + i * rowHeight, width: columnWidth, height: rowHeight },
      })),
    };
  });
  const notesTop = top + stacked * HEADING_HEIGHT + (stacked - 1) * STACK_GAP + listRows * rowHeight + notesGap;
  const notes = HELP_NOTES.map((text, i) => ({
    text,
    rect: { x: body.x, y: notesTop + i * rowHeight, width: body.width, height: rowHeight },
  }));
  const scrolls = maxScroll > 0;
  // As long, against the body, as the body is against everything in it.
  const barHeight = Math.min(body.height, Math.max(LEAST_SCROLL_BAR, Math.round((body.height * body.height) / contentHeight)));
  return {
    title: "Help",
    closeHint: `${HELP_KEY_LABEL}, Esc or a click closes this`,
    scrollHint: scrolls ? "Wheel or arrow keys scroll." : null,
    panel,
    titleRow: { x: panel.x + PAD, y: panel.y + PAD, width: Math.max(0, width - PAD * 2), height: Math.min(TITLE_HEIGHT, Math.max(0, height - PAD * 2)) },
    body,
    scroll: scrolled,
    maxScroll,
    scrollBar: scrolls
      ? {
          // In the panel's padding, clear of the lines.
          x: body.x + body.width + Math.floor((PAD - SCROLL_BAR_WIDTH) / 2),
          y: body.y + Math.round(((body.height - barHeight) * scrolled) / maxScroll),
          width: SCROLL_BAR_WIDTH,
          height: barHeight,
        }
      : null,
    rowHeight,
    fontPx: Math.min(MOST_FONT_PX, rowHeight - ROW_LEADING),
    sections,
    notes,
  };
}

/**
 * A wheel event's `deltaMode` when it counts in lines and in pages: the browser's `WheelEvent.DOM_DELTA_LINE` and
 * `DOM_DELTA_PAGE`, written out because this module is kept free of the DOM. Any other mode counts in pixels.
 */
const WHEEL_IN_LINES = 1;
const WHEEL_IN_PAGES = 2;

/** Where the scroll is after the mouse wheel turned: `deltaY` and `deltaMode` as the browser's wheel event gives them (pixels, lines or pages). */
export function helpWheelScroll(screen: Size, scroll: number, deltaY: number, deltaMode: number): number {
  const help = helpScreen(screen, scroll);
  const unit = deltaMode === WHEEL_IN_LINES ? help.rowHeight : deltaMode === WHEEL_IN_PAGES ? help.body.height : 1;
  return helpScreen(screen, help.scroll + deltaY * unit).scroll;
}

/** Where the scroll is after a press of an arrow key: `dy` is 1 for down, -1 for up and 0 for a key that goes sideways. */
export function helpKeyScroll(screen: Size, scroll: number, dy: number): number {
  const help = helpScreen(screen, scroll);
  return helpScreen(screen, help.scroll + dy * KEY_SCROLL_ROWS * help.rowHeight).scroll;
}
