import { BUILDING_STATS, type BuildingView, saleValue } from "../sim";
import { BUTTON_MARGIN, BUTTONS_HEADER } from "./buildPanel";
import { KEY_BADGE, menuButtonParts } from "./buttonPainter";
import type { Rect } from "./layout";
import { BUTTON_BG, BUTTON_COST, BUTTON_EDGE, BUTTON_KEY_BG, HUD_TEXT } from "./palette";
import { sellButton } from "./sellPanel";

// Draws the selected Building's Sell button from the same pure function
// main.ts hit-tests with. It has no picture: the Building it sells is the one
// marked on the Map, and its rows sit where a build or train button's do.

/** What the sell key is called on its badge: the word both keys that sell carry. */
const SELL_KEY_LABEL = "Del";
/** Wider than a letter's badge, for a word. */
const SELL_BADGE_WIDTH = 28;
const PAD = 8;

/** The heading over a Sell button that stands alone, for a Building with no train menu to name it. */
export function drawSellHeading(ctx: CanvasRenderingContext2D, building: BuildingView, area: Rect): void {
  ctx.textBaseline = "middle";
  ctx.font = "bold 13px system-ui, sans-serif";
  ctx.fillStyle = HUD_TEXT;
  ctx.textAlign = "left";
  ctx.fillText(BUILDING_STATS[building.kind].name, area.x + BUTTON_MARGIN, area.y + BUTTONS_HEADER / 2);
}

/** The Sell button for `building`, the selected one, in the menu's `area`. */
export function drawSellButton(ctx: CanvasRenderingContext2D, building: BuildingView, area: Rect): void {
  const rect = sellButton(area, building.kind);
  const parts = menuButtonParts(rect.height);
  ctx.save();
  // Like a menu button squeezed on a short window, it cuts its rows off at its own edge.
  ctx.beginPath();
  ctx.rect(rect.x, rect.y, rect.width, rect.height);
  ctx.clip();
  ctx.textBaseline = "middle";
  ctx.fillStyle = BUTTON_BG;
  ctx.fillRect(rect.x, rect.y, rect.width, rect.height);
  const textX = rect.x + PAD;
  const textW = rect.width - PAD * 2;
  ctx.fillStyle = HUD_TEXT;
  ctx.font = "bold 12px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(`Sell ${BUILDING_STATS[building.kind].name}`, textX, rect.y + parts.nameY, textW);
  if (parts.keyY !== null && parts.costY !== null) {
    ctx.fillStyle = BUTTON_KEY_BG;
    ctx.fillRect(textX, rect.y + parts.keyY, SELL_BADGE_WIDTH, KEY_BADGE);
    ctx.fillStyle = HUD_TEXT;
    ctx.font = "bold 11px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(SELL_KEY_LABEL, textX + SELL_BADGE_WIDTH / 2, rect.y + parts.keyY + KEY_BADGE / 2 + 1);
    // What comes back, in the colour a cost is written in, with a plus: this button pays.
    ctx.fillStyle = BUTTON_COST;
    ctx.font = "bold 13px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(`+${saleValue(building.kind)}`, textX + SELL_BADGE_WIDTH + 6, rect.y + parts.costY);
  }
  ctx.fillStyle = HUD_TEXT;
  ctx.font = "11px system-ui, sans-serif";
  ctx.textAlign = "left";
  const hints = ["Half its cost back.", "Gone at once."];
  const lines = parts.hintYs.length;
  const shown = lines === 1 ? [hints.join(" ")] : hints.slice(0, lines);
  for (const [line, text] of shown.entries()) ctx.fillText(text, textX, rect.y + parts.hintYs[line]!, textW);
  ctx.fillStyle = BUTTON_EDGE;
  ctx.fillRect(rect.x, rect.y, rect.width, 1);
  ctx.fillRect(rect.x, rect.y + rect.height - 1, rect.width, 1);
  ctx.fillRect(rect.x, rect.y, 1, rect.height);
  ctx.fillRect(rect.x + rect.width - 1, rect.y, 1, rect.height);
  ctx.restore();
}
