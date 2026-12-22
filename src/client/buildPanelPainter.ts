import { BUILDING_STATS, type BuildingKind, type PlayerView, type UnitKind } from "../sim";
import { buildButtons, buildTabRects, buttonLook, type ButtonState, tabKeyBadge } from "./buildPanel";
import { type BuildTabId, readyTab } from "./buildTabs";
import { drawKeyBadgeAt, drawMenuButton, KEY_BADGE } from "./buttonPainter";
import { TAB_KEY_LABEL } from "./keys";
import type { Rect } from "./layout";
import { needsLines } from "./lockedLabel";
import {
  BUTTON_BG,
  BUTTON_EDGE,
  BUTTON_LOCKED,
  BUTTON_PLACING_EDGE,
  BUTTON_PROGRESS,
  BUTTON_READY,
  BUTTON_READY_EDGE,
  HUD_TEXT,
  TAB_AWAY_BG,
  TAB_AWAY_TEXT,
} from "./palette";
import { powerButtonLabel } from "./powerReadout";

// Draws the HQ's build tabs and the buttons of the one on show, from the same pure functions main.ts hit-tests with.

type Look = ButtonState | "placing";

/** A locked button's hint is not here: it names what that Building needs (lockedLabel.ts). */
const HINTS: Record<Exclude<Look, "locked">, readonly string[]> = {
  available: [],
  unaffordable: ["not enough", "Credits"],
  busy: ["HQ busy"],
  building: ["right-click", "to cancel"],
  ready: ["ready: click,", "then pick a spot"],
  placing: ["placing: pick a spot", "Esc cancels"],
};

/** A Building's picture is shown at 2 like the Map, or at 3 where a small sprite would look lost. */
const LARGEST_PICTURE_SCALE = 3;

/** Side of the square mark on a tab whose Building is ready to place. */
const READY_MARK = 6;

/**
 * The tab row: the tab on show lit like a button and joined to the buttons
 * under it, the other dark. `marked` is the tab holding a Building that is
 * ready to place while another tab is on show: it wears the ready colour on
 * its frame and a mark beside its name.
 */
function drawTabRow(ctx: CanvasRenderingContext2D, area: Rect, shown: BuildTabId, marked: BuildTabId | null): void {
  ctx.font = "bold 12px system-ui, sans-serif";
  for (const { id, name, rect } of buildTabRects(area)) {
    if (rect.height <= 0) continue;
    const on = id === shown;
    const ready = id === marked;
    ctx.fillStyle = on ? BUTTON_BG : TAB_AWAY_BG;
    ctx.fillRect(rect.x, rect.y, rect.width, rect.height);
    ctx.fillStyle = ready ? BUTTON_READY_EDGE : BUTTON_EDGE;
    const thick = ready ? 2 : 1;
    ctx.fillRect(rect.x, rect.y, rect.width, thick);
    ctx.fillRect(rect.x, rect.y, thick, rect.height);
    ctx.fillRect(rect.x + rect.width - thick, rect.y, thick, rect.height);
    // Only a tab that is away has a foot: the one on show opens onto its buttons.
    if (!on) ctx.fillRect(rect.x, rect.y + rect.height - thick, rect.width, thick);
    ctx.fillStyle = on ? HUD_TEXT : ready ? BUTTON_READY_EDGE : TAB_AWAY_TEXT;
    ctx.textAlign = "center";
    const middle = rect.y + rect.height / 2 + 1;
    // The name moves over a little for the mark, so the two sit in the middle together.
    const nameX = rect.x + rect.width / 2 - (ready ? (READY_MARK + 4) / 2 : 0);
    ctx.fillText(name, nameX, middle, rect.width - 8);
    if (ready) {
      const nameWidth = Math.min(ctx.measureText(name).width, rect.width - 8);
      ctx.fillRect(Math.round(nameX + nameWidth / 2 + 4), Math.round(middle - READY_MARK / 2 - 1), READY_MARK, READY_MARK);
    }
  }
  const badge = tabKeyBadge(area);
  if (badge.height >= KEY_BADGE) drawKeyBadgeAt(ctx, TAB_KEY_LABEL, badge.x, badge.y, badge.width);
}

/**
 * `tab` is the build tab on show. `placing` is the Building the person is
 * placing, if any; `icon` gives a Building's still picture in the Player's
 * colours. `pressedLocked` is the locked button just pressed, if any: its
 * frame lights up for a moment.
 */
export function drawBuildPanel(
  ctx: CanvasRenderingContext2D,
  view: PlayerView,
  area: Rect,
  tab: BuildTabId,
  placing: BuildingKind | null,
  icon: (kind: BuildingKind) => HTMLCanvasElement,
  pressedLocked: BuildingKind | UnitKind | null,
): void {
  ctx.textBaseline = "middle";
  drawTabRow(ctx, area, tab, readyTab(view.production, tab));
  for (const [index, { kind, rect }] of buildButtons(area, tab).entries()) {
    const look = buttonLook(view, kind, placing);
    const greyed = look === "locked" || look === "unaffordable" || look === "busy";
    const pressed = look === "locked" && pressedLocked === kind;
    const progress = view.production?.progress ?? 0;
    const stats = BUILDING_STATS[kind];
    // The frame says what the button is doing: ready to place, or being placed right now.
    const marked = look === "placing" || look === "ready";
    drawMenuButton(ctx, rect, {
      index,
      name: stats.name,
      cost: stats.cost,
      power: powerButtonLabel(kind),
      greyed,
      picture: icon(kind),
      largestScale: LARGEST_PICTURE_SCALE,
      // Dim while it cannot be started and while it is being built; the built share shows bright from the ground up.
      pictureDimmed: greyed || look === "building",
      builtShare: look === "building" ? progress : null,
      corner: null,
      hints: look === "locked" ? [] : HINTS[look],
      ...(look === "locked" ? { reason: needsLines(view.locked.buildings[kind] ?? []) } : {}),
      bar: look === "building" || marked ? { share: progress, colour: look === "building" ? BUTTON_PROGRESS : BUTTON_READY } : null,
      edge: {
        colour: pressed ? BUTTON_LOCKED : look === "placing" ? BUTTON_PLACING_EDGE : look === "ready" ? BUTTON_READY_EDGE : BUTTON_EDGE,
        thick: marked || pressed ? 2 : 1,
      },
    });
  }
}
