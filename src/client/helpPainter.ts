import type { Size } from "./camera";
import type { HelpScreen } from "./help";
import {
  HELP_DOES,
  HELP_HEADING,
  HELP_ROW_TINT,
  HELP_SCROLL_BAR,
  HELP_SCROLL_GROOVE,
  HUD_TEXT,
  PANEL_BG,
  PANEL_EDGE,
  SCREEN_DIM,
} from "./palette";

/** Room kept clear at each end of a line and between its two columns. */
const INSET = 8;

/** Dims everything and draws the help panel: the title row, then each list's heading and lines as far as they are scrolled, cut off at the body's edges. */
export function drawHelpScreen(ctx: CanvasRenderingContext2D, help: HelpScreen, screen: Size): void {
  ctx.fillStyle = SCREEN_DIM;
  ctx.fillRect(0, 0, screen.width, screen.height);
  const { panel, titleRow } = help;
  ctx.fillStyle = PANEL_BG;
  ctx.fillRect(panel.x, panel.y, panel.width, panel.height);
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 2;
  ctx.strokeRect(panel.x + 1, panel.y + 1, panel.width - 2, panel.height - 2);

  ctx.textBaseline = "middle";
  const titleY = titleRow.y + titleRow.height / 2 - 6;
  ctx.textAlign = "left";
  ctx.fillStyle = HUD_TEXT;
  ctx.font = "bold 24px system-ui, sans-serif";
  ctx.fillText(help.title, titleRow.x, titleY);
  const titleWidth = ctx.measureText(help.title).width;
  ctx.textAlign = "right";
  ctx.fillStyle = HELP_DOES;
  ctx.font = "13px system-ui, sans-serif";
  // Squeezed rather than run under the title in a narrow window.
  const hint = help.scrollHint ? `${help.scrollHint} ${help.closeHint}` : help.closeHint;
  ctx.fillText(hint, titleRow.x + titleRow.width, titleY, Math.max(0, titleRow.width - titleWidth - INSET * 2));

  const { body, scrollBar } = help;
  if (scrollBar) {
    ctx.fillStyle = HELP_SCROLL_GROOVE;
    ctx.fillRect(scrollBar.x, body.y, scrollBar.width, body.height);
    ctx.fillStyle = HELP_SCROLL_BAR;
    ctx.fillRect(scrollBar.x, scrollBar.y, scrollBar.width, scrollBar.height);
  }
  ctx.save();
  // A line scrolled part of the way out is cut at the body's edge, so nothing runs under the title or off the panel.
  ctx.beginPath();
  ctx.rect(body.x, body.y, body.width, body.height);
  ctx.clip();
  ctx.textAlign = "left";
  for (const section of help.sections) {
    const h = section.heading;
    ctx.fillStyle = HELP_HEADING;
    ctx.font = `bold ${help.fontPx + 1}px system-ui, sans-serif`;
    ctx.fillText(h.text, h.rect.x + INSET, h.rect.y + h.rect.height / 2);
    ctx.fillStyle = PANEL_EDGE;
    ctx.fillRect(h.rect.x, h.rect.y + h.rect.height - 3, h.rect.width, 1);
    section.rows.forEach((row, index) => {
      const r = row.rect;
      if (index % 2 === 1) {
        ctx.fillStyle = HELP_ROW_TINT;
        ctx.fillRect(r.x, r.y, r.width, r.height);
      }
      const y = r.y + r.height / 2;
      // Each text is given its column's width, so a long one is squeezed instead of running into the next.
      ctx.fillStyle = HUD_TEXT;
      ctx.font = `bold ${help.fontPx}px system-ui, sans-serif`;
      ctx.fillText(row.keys, r.x + INSET, y, Math.max(0, section.keysWidth - INSET * 2));
      ctx.fillStyle = HELP_DOES;
      ctx.font = `${help.fontPx}px system-ui, sans-serif`;
      ctx.fillText(row.does, r.x + section.keysWidth, y, Math.max(0, r.width - section.keysWidth - INSET));
    });
  }
  ctx.fillStyle = HELP_DOES;
  ctx.font = `${help.fontPx}px system-ui, sans-serif`;
  for (const note of help.notes) {
    // Squeezed to the panel's width rather than run off it in a narrow window.
    ctx.fillText(note.text, note.rect.x + INSET, note.rect.y + note.rect.height / 2, Math.max(0, note.rect.width - INSET * 2));
  }
  ctx.restore();
  ctx.textAlign = "start";
  ctx.textBaseline = "alphabetic";
}
