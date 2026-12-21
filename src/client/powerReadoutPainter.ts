import type { PowerView } from "../sim";
import type { Rect } from "./layout";
import { BUTTON_WELL, PANEL_EDGE, POWER_DRAWS, POWER_FINE } from "./palette";
import { type PowerButtonLabel, powerReadout } from "./powerReadout";

// Draws the side panel's power line and the power mark on a build button,
// from the pure functions in powerReadout.ts.

const BAR_WIDTH = 56;
const BAR_HEIGHT = 6;
const BOLT_WIDTH = 6;

/** A small lightning bolt with its top-left corner at x, y, 6 wide and 10 tall, in the current fill colour. */
function drawBolt(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.beginPath();
  ctx.moveTo(x + 4, y);
  ctx.lineTo(x, y + 6);
  ctx.lineTo(x + 3, y + 6);
  ctx.lineTo(x + 2, y + 10);
  ctx.lineTo(x + 6, y + 4);
  ctx.lineTo(x + 3, y + 4);
  ctx.closePath();
  ctx.fill();
}

/** The power line in `area`: a bolt, draw and supply as numbers, and a bar at the right that fills as the supply is used. */
export function drawPowerReadout(ctx: CanvasRenderingContext2D, power: PowerView, area: Rect): void {
  if (area.width <= 0) return;
  const readout = powerReadout(power);
  const mid = area.y + Math.round(area.height / 2);
  ctx.fillStyle = readout.colour;
  drawBolt(ctx, area.x, mid - 5);
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.font = "bold 12px system-ui, sans-serif";
  const textX = area.x + BOLT_WIDTH + 5;
  const bar = { x: area.x + area.width - BAR_WIDTH, y: mid - BAR_HEIGHT / 2, width: BAR_WIDTH, height: BAR_HEIGHT };
  // Squeezed rather than run under the bar: "short" makes the line its longest just when it matters most.
  ctx.fillText(readout.text, textX, mid + 1, Math.max(0, bar.x - 6 - textX));
  ctx.fillStyle = BUTTON_WELL;
  ctx.fillRect(bar.x, bar.y, bar.width, bar.height);
  ctx.fillStyle = readout.colour;
  ctx.fillRect(bar.x, bar.y, Math.round(bar.width * readout.barShare), bar.height);
  ctx.strokeStyle = readout.short ? readout.colour : PANEL_EDGE;
  ctx.lineWidth = 1;
  ctx.strokeRect(bar.x - 0.5, bar.y - 0.5, bar.width + 1, bar.height + 1);
}

/** A build button's power mark, a bolt and the number, ending at `right` on the line whose middle is `midY`. */
export function drawPowerMark(ctx: CanvasRenderingContext2D, label: PowerButtonLabel, right: number, midY: number, greyed: string | null): void {
  ctx.font = "bold 11px system-ui, sans-serif";
  ctx.textAlign = "right";
  ctx.fillStyle = greyed ?? (label.supplies ? POWER_FINE : POWER_DRAWS);
  ctx.fillText(label.text, right, midY);
  drawBolt(ctx, right - ctx.measureText(label.text).width - BOLT_WIDTH - 2, midY - 5);
  // The button's hints follow on the same context and are written from the left.
  ctx.textAlign = "left";
}
