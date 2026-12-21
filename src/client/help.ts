import type { Size } from "./camera";
import { FIRST_GROUP, LAST_GROUP } from "./controlGroups";
import { HELP_KEY_LABEL } from "./keys";
import type { Rect } from "./layout";

// The help screen: every key and what the mouse does, shown over the game.
// Pure, so what it lists and where each line sits are unit tested; the painter
// draws from it and main.ts opens and closes it. The key lines are checked
// against the key table in keys.ts by help.test.ts, so the two stay in step.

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
    codes: ["KeyZ", "KeyX", "KeyC", "KeyV", "KeyB", "KeyN", "Comma"],
    keys: "Z X C V B N ,",
    does: "Press the side panel's buttons, top to bottom.",
  },
  { codes: GROUP_CODES, keys: GROUP_KEYS, does: "Select a Control Group. Twice quickly: look at it." },
  { codes: GROUP_CODES, keys: `Shift + ${GROUP_KEYS}`, does: "Save the selected Units as that Control Group." },
  { codes: ["KeyA"], keys: "A, then left-click", does: "Attack-move there, fighting enemies on the way." },
  { codes: ["KeyS"], keys: "S", does: "Stop the selected Units." },
  { codes: ["KeyU"], keys: "U", does: "Unload the selected Troop Carriers." },
  { codes: ["Delete", "Backspace"], keys: "Delete or Backspace", does: "Sell the selected Building for half its cost." },
  { codes: ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"], keys: "Arrow keys", does: "Scroll the Map." },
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
  readonly panel: Rect;
  /** The row the title and the close hint share, at the top of the panel. */
  readonly titleRow: Rect;
  readonly rowHeight: number;
  readonly fontPx: number;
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
/** Lines are as tall as the window allows between these; the least still fits the smallest text that reads. */
const MOST_ROW_HEIGHT = 24;
const LEAST_ROW_HEIGHT = 16;
/** How much taller a line is than its text. */
const ROW_LEADING = 5;
const MOST_FONT_PX = 14;

/**
 * Where everything on the help screen goes: a panel in the middle of the
 * screen with the two lists side by side, or one under the other in a narrow
 * window. Lines shrink to fit a short window, down to the least that reads;
 * below that the panel runs off the bottom rather than the top.
 */
export function helpScreen(screen: Size): HelpScreen {
  const width = Math.max(0, Math.min(MAX_WIDTH, screen.width - MARGIN * 2));
  const sideBySide = width >= SIDE_BY_SIDE_FROM;
  const columns = sideBySide ? HELP_SECTIONS.length : 1;
  const lengths = HELP_SECTIONS.map((section) => section.rows.length);
  const listRows = sideBySide ? Math.max(...lengths) : lengths.reduce((sum, n) => sum + n, 0);
  // A note is a line like any other, so it shrinks with them on a short window.
  const rowsDown = listRows + HELP_NOTES.length;
  const stacked = sideBySide ? 1 : HELP_SECTIONS.length;
  const notesGap = HELP_NOTES.length > 0 ? NOTES_GAP : 0;
  const fixed = PAD * 2 + TITLE_HEIGHT + stacked * HEADING_HEIGHT + (stacked - 1) * STACK_GAP + notesGap;
  const fits = Math.floor((screen.height - MARGIN * 2 - fixed) / rowsDown);
  const rowHeight = Math.max(LEAST_ROW_HEIGHT, Math.min(MOST_ROW_HEIGHT, fits));
  const height = fixed + rowsDown * rowHeight;
  const panel = {
    x: Math.max(0, Math.round((screen.width - width) / 2)),
    y: Math.max(0, Math.round((screen.height - height) / 2)),
    width,
    height,
  };
  const columnWidth = Math.max(0, Math.floor((width - PAD * 2 - (columns - 1) * COLUMN_GAP) / columns));
  const top = panel.y + PAD + TITLE_HEIGHT;
  let stackY = top;
  const sections = HELP_SECTIONS.map((section, index) => {
    const x = panel.x + PAD + (sideBySide ? index * (columnWidth + COLUMN_GAP) : 0);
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
    rect: { x: panel.x + PAD, y: notesTop + i * rowHeight, width: Math.max(0, width - PAD * 2), height: rowHeight },
  }));
  return {
    title: "Help",
    closeHint: `${HELP_KEY_LABEL}, Esc or a click closes this`,
    panel,
    titleRow: { x: panel.x + PAD, y: panel.y + PAD, width: Math.max(0, width - PAD * 2), height: TITLE_HEIGHT },
    rowHeight,
    fontPx: Math.min(MOST_FONT_PX, rowHeight - ROW_LEADING),
    sections,
    notes,
  };
}
