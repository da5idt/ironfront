import type { Visibility } from "../sim";
import { ART } from "./art/artPalette";

// Interface colours. Art colours (terrain, Ore, the Players' colours, concrete and so on)
// live in the one art table, ART in ./art/artPalette (ADR 0003).

/** Opacity (0..255) of the black laid over each Cell: Unexplored hides all, Fogged dims. */
export const FOG_ALPHA: Record<Visibility, number> = {
  unexplored: 255,
  fogged: 140,
  visible: 0,
};

export const SELECTION_MARKER = ART.marker.selection;
export const MOVE_MARKER = "#8ef08e";
/** The marker and hint of an Attack-move: warm where the plain move is green. */
export const ATTACK_MOVE_MARKER = "#ff9a5c";
export const RALLY_LINE = "rgba(244, 244, 160, 0.7)";
export const RALLY_FLAG = "#f0c040";
export const DRAG_BOX_LINE = "#d8f0d8";
export const DRAG_BOX_FILL = "rgba(200, 240, 200, 0.12)";

export const HUD_TEXT = "#f2f2f2";
export const HUD_BG = "rgba(10, 12, 16, 0.75)";

export const BUTTON_BG = "#222833";
export const BUTTON_EDGE = "#3a414c";
export const BUTTON_PROGRESS = "rgba(80, 140, 220, 0.45)";
export const BUTTON_READY = "rgba(95, 211, 95, 0.4)";
export const BUTTON_DISABLED_TEXT = "#6b717b";
/** The key letter badge on a button: the frame's own colour, so the badge reads as part of the button. */
export const BUTTON_KEY_BG = BUTTON_EDGE;
/** The dark well a button's picture sits in. */
export const BUTTON_WELL = "#0d1014";
export const BUTTON_COST = "#f0c040";
export const BUTTON_READY_EDGE = "#5fd35f";
/** A locked button's reason, and its frame for a moment after it is pressed: warm, so it stands out of the greyed text without reading as an alarm. */
export const BUTTON_LOCKED = "#d9a760";
/** A build tab that is not on show: darker than a button, with its name dimmed but still plain to read. */
export const TAB_AWAY_BG = "#181c24";
export const TAB_AWAY_TEXT = "#9aa1ac";
/** The frame round the button of the Building being placed. */
export const BUTTON_PLACING_EDGE = "#f4f4a0";
/** The sound strip: lit and unlit steps of a volume level, and a muted channel's mark. */
export const VOLUME_ON = "#6fb0e0";
export const VOLUME_OFF = "#2c323c";
export const SOUND_MUTED = "#f06a55";
/** The power readout and a build button's power mark: enough power, and the warning colour of a Player short of it. */
export const POWER_FINE = "#8fd6b4";
export const POWER_SHORT = "#f06a55";
/** A build button's mark for a Building that draws power: quiet, as most do. */
export const POWER_DRAWS = "#c8ccd2";
/** The banner that shows an alert's text when it is not spoken. */
export const ALERT_BG = "#15181e";
export const ALERT_EDGE = "#f0c040";
export const ALERT_TEXT = "#f2f2f2";

export const PANEL_BG = "#15181e";
export const PANEL_EDGE = "#2c323c";
export const MINIMAP_BACK = "#000";
export const MINIMAP_FRAME = "#f2f2f2";

/** The Victory, defeat and Paused screens. */
export const SCREEN_DIM = "rgba(0, 0, 0, 0.6)";
export const SCREEN_TONES = { good: "#7fe07f", bad: "#f06a55", neutral: "#f2f2f2" } as const;

/** The help screen: a list's heading, what a line's key or click does, and the tint behind every other line. */
export const HELP_HEADING = "#f0c040";
export const HELP_DOES = "#c8ccd2";
export const HELP_ROW_TINT = "rgba(255, 255, 255, 0.04)";
/** The help screen's scroll bar, and the groove it runs in. */
export const HELP_SCROLL_BAR = "#6b717b";
export const HELP_SCROLL_GROOVE = "#0d1014";
