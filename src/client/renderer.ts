import type { BuildingKind, CellPos, EntityId, PlayerView, UnitKind } from "../sim";
import { BuildingPainter, type PlacingPreview } from "./art/buildingPainter";
import { EffectPainter } from "./art/effectPainter";
import { drawBrackets, drawGroupNumber, drawHealthBar, drawPassengerMarks, HEALTH_BAR_PX } from "./art/markerPainter";
import { PixelWorld } from "./art/pixelWorld";
import { ART_CELL_PX } from "./art/terrainArt";
import { UnitPainter } from "./art/unitPainter";
import { drawBuildPanel } from "./buildPanelPainter";
import type { BuildTabId } from "./buildTabs";
import { type Camera, mapToScreen, type Size } from "./camera";
import type { Layout, Rect } from "./layout";
import type { HelpScreen } from "./help";
import { drawHelpScreen } from "./helpPainter";
import { MinimapPainter } from "./minimapPainter";
import type { ScreenOverlay } from "./screenOverlay";
import { drawScreenOverlay } from "./screenOverlayPainter";
import {
  ATTACK_MOVE_MARKER,
  DRAG_BOX_FILL,
  DRAG_BOX_LINE,
  HUD_BG,
  HUD_TEXT,
  MOVE_MARKER,
  PANEL_BG,
  PANEL_EDGE,
} from "./palette";
import { drawPowerReadout } from "./powerReadoutPainter";
import { buildingRise, effectInSight, type Presentation, turretFacing } from "./presentation";
import { drawRallyPoint } from "./selectedBuildingPainter";
import type { Selection } from "./selection";
import type { MixerSettings } from "./sfx/mixer";
import { drawAlertBanner } from "./sfx/alertBannerPainter";
import { drawSoundStrip } from "./sfx/soundStripPainter";
import { trainerOf } from "./trainPanel";
import { drawSellButton, drawSellHeading } from "./sellPanelPainter";
import { sellableOf } from "./sidePanel";
import { drawTrainPanel } from "./trainPanelPainter";
import { passengerMarks, UNIT_BRACKET_PX, unitMarkerBoxes } from "./unitMarkers";

// Draws a PlayerView. It only reads; it never changes the Match (ADR 0002).

/** Client-only things to draw on top of the Match. */
export interface Overlay {
  readonly selection: Selection;
  /** Each grouped Unit's Control Group number, drawn beside it. */
  readonly groupNumbers: ReadonlyMap<EntityId, number>;
  /** Corners of the box being dragged, in Map-view pixels, if any. */
  readonly dragBox: { readonly a: { x: number; y: number }; readonly b: { x: number; y: number } } | null;
  /** The Cell of the last move or Attack-move Command, and how far its fade-out has got (0..1). */
  readonly moveMarker: { readonly cell: CellPos; readonly age: number; readonly kind: "move" | "attackMove" } | null;
  /** What the next click will do, said at the bottom of the Map view while a mode such as Attack-move waits for it; null for none. */
  readonly hint: string | null;
  /** The footprint preview while placing a finished Building. */
  readonly placement: PlacingPreview | null;
  /** The build tab on show in the side panel while it shows the HQ's build menu. */
  readonly buildTab: BuildTabId;
  /** The finished Building the person is placing, wherever the mouse is; its button shows it. */
  readonly placing: BuildingKind | null;
  /** The locked build or train button the person has just pressed, for as long as its frame stays lit; null for none. */
  readonly pressedLocked: BuildingKind | UnitKind | null;
  /** The Victory, defeat or Paused screen over everything, if one shows. */
  readonly screen: ScreenOverlay | null;
  /** The help screen, when it is open: drawn instead of `screen`, so no title shows through its panel. */
  readonly help: HelpScreen | null;
  /** The sound settings, shown in the strip at the bottom of the panel. */
  readonly sound: MixerSettings;
  /** An alert's text to show at the top of the Map view, when it was not spoken; null for none. */
  readonly alert: string | null;
  /** How Units face, where Turrets aim, and the effects and marks of the fight, from the presentation module. */
  readonly presentation: Presentation;
  /** The selected own Building, if any; one that trains Units turns the side panel into its train buttons. */
  readonly selectedBuilding: EntityId | null;
}

export class Renderer {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly world = new PixelWorld();
  private readonly minimap = new MinimapPainter();
  private readonly buildings = new BuildingPainter();
  private readonly units = new UnitPainter();
  private readonly effects = new EffectPainter();

  constructor(private readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D is not available");
    this.ctx = ctx;
  }

  /** Draws one frame. `alpha` (0..1) is how far we are between the last Tick and the next. */
  draw(view: PlayerView, cam: Camera, screen: Size, layout: Layout, alpha: number, overlay: Overlay): void {
    const { ctx } = this;
    const dpr = this.canvas.width / screen.width;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, screen.width, screen.height);

    // The Map view sits right of the panel; moving the origin to its corner lets
    // everything on the Map be drawn in Map-view pixels, as the camera maths gives them.
    const { mapView } = layout;
    ctx.save();
    ctx.beginPath();
    ctx.rect(mapView.x, mapView.y, mapView.width, mapView.height);
    ctx.clip();
    ctx.translate(mapView.x, mapView.y);
    // The origin is already at the Map view's corner, so the pixel world draws into a rect at 0,0.
    const viewRect = { x: 0, y: 0, width: mapView.width, height: mapView.height };
    // Game time, so idle animation and smoke stop while paused.
    const time = view.tick + alpha;
    // The pixel world (ADR 0003): ground, then Buildings on it, at the art's own resolution.
    const shown = overlay.presentation;
    this.world.drawGround(ctx, view, cam, viewRect, alpha, (art) => {
      // Wrecks and rubble lie on the ground: under the Buildings (a new one may go up on old rubble) and under the fog.
      this.effects.drawMarks(art, shown.marks, time);
      this.buildings.draw(
        art,
        view.buildings,
        time,
        (b) => buildingRise(shown, b, time),
        (id) => turretFacing(shown, id),
      );
    });
    // After the ground and Buildings, so remembered Buildings sit dimmed under it;
    // before Units, which are only ever listed where the Player can see.
    this.world.drawFog(ctx, view, cam, viewRect);
    const selectedBuilding = view.buildings.find((b) => b.id === overlay.selectedBuilding);
    if (selectedBuilding) drawRallyPoint(ctx, selectedBuilding, cam);
    if (overlay.moveMarker) this.drawMoveMarker(overlay.moveMarker, cam);
    // The pixel world's layer over the fog: Units are only ever listed where the Player can see, and
    // effects are checked against the fog as it is now, since they outlive the Tick that made them.
    // Effects go over the Units they hit.
    this.world.drawAboveFog(ctx, cam, viewRect, (art) => {
      this.units.draw(art, view.units, alpha, time, shown.units);
      this.effects.drawEffects(art, shown.effects, time, (e) => effectInSight(e, view.map));
      this.drawMarkers(art, view, alpha, overlay, cam);
      if (overlay.placement) this.buildings.drawPlacing(art, overlay.placement, view.playerId);
    });
    if (overlay.dragBox) this.drawDragBox(overlay.dragBox.a, overlay.dragBox.b);
    this.drawHud(view, mapView);
    if (overlay.hint) this.drawHint(overlay.hint, mapView);
    ctx.restore();

    this.drawPanel(layout.panel);
    this.minimap.draw(ctx, view, layout.minimap, cam, mapView, alpha);
    drawPowerReadout(ctx, view.power, layout.power);
    const trainer = trainerOf(view.buildings, overlay.selectedBuilding);
    const sellable = sellableOf(view, overlay.selectedBuilding);
    if (trainer) drawTrainPanel(ctx, view.credits, trainer, layout.buttons, (kind) => this.units.icon(kind, view.playerId), view.locked.units, overlay.pressedLocked);
    else if (sellable) drawSellHeading(ctx, sellable, layout.buttons);
    else drawBuildPanel(ctx, view, layout.buttons, overlay.buildTab, overlay.placing, (kind) => this.buildings.icon(kind, view.playerId), overlay.pressedLocked);
    if (sellable) drawSellButton(ctx, sellable, layout.buttons);
    drawSoundStrip(ctx, overlay.sound, layout.soundStrip);
    if (overlay.alert) drawAlertBanner(ctx, overlay.alert, mapView);
    if (overlay.help) drawHelpScreen(ctx, overlay.help, screen);
    else if (overlay.screen) drawScreenOverlay(ctx, overlay.screen, screen);
  }

  /** Selection brackets and health bars, in art pixels, over everything on the Map. */
  private drawMarkers(art: CanvasRenderingContext2D, view: PlayerView, alpha: number, overlay: Overlay, cam: Camera): void {
    const U = ART_CELL_PX;
    // The same for every Unit: only the zoom moves the markers about.
    const boxes = unitMarkerBoxes(cam.cellPx);
    for (const b of view.buildings) {
      const selected = b.id === overlay.selectedBuilding;
      const x = b.x * U;
      const y = b.y * U;
      if (selected) drawBrackets(art, x - 1, y - 1, b.width * U + 2, b.height * U + 2, 4);
      // Damaged Buildings always show their health; a remembered one's is only as last seen, so it shows none.
      if (selected || (b.hp < b.maxHp && !b.remembered)) {
        drawHealthBar(art, x + 1, y - HEALTH_BAR_PX - 2, b.width * U - 2, b.hp / b.maxHp);
      }
    }
    for (const u of view.units) {
      const selected = overlay.selection.has(u.id);
      const group = overlay.groupNumbers.get(u.id);
      // Damaged Units always show their health, so a fight reads without selecting anything.
      const showHealth = selected || u.hp < u.maxHp;
      // Always on the Player's own Troop Carriers, selected or not: how full each is reads at a glance.
      const marks = passengerMarks(u, boxes);
      if (!showHealth && group === undefined && marks.length === 0) continue;
      const cx = Math.round((u.prevX + (u.x - u.prevX) * alpha) * U);
      const cy = Math.round((u.prevY + (u.y - u.prevY) * alpha) * U);
      if (selected) drawBrackets(art, cx + boxes.brackets.x, cy + boxes.brackets.y, UNIT_BRACKET_PX, UNIT_BRACKET_PX, 3);
      if (group !== undefined) drawGroupNumber(art, cx, cy, boxes.groupNumber, group, boxes.groupDotPx);
      if (marks.length > 0) drawPassengerMarks(art, cx, cy, marks);
      if (showHealth) {
        drawHealthBar(art, cx + boxes.healthBar.x, cy + boxes.healthBar.y, boxes.healthBar.width, u.hp / u.maxHp);
      }
    }
  }

  private drawPanel(panel: Rect): void {
    const { ctx } = this;
    ctx.fillStyle = PANEL_BG;
    ctx.fillRect(panel.x, panel.y, panel.width, panel.height);
    // The edge line faces the Map view, on the panel's right.
    ctx.fillStyle = PANEL_EDGE;
    ctx.fillRect(panel.x + panel.width - 1, panel.y, 1, panel.height);
  }

  /** A ring that grows and fades where the Command pointed; an Attack-move's is another colour with cross-hair ticks, so the two are told apart at a glance. */
  private drawMoveMarker(marker: NonNullable<Overlay["moveMarker"]>, cam: Camera): void {
    const { ctx } = this;
    const { cell, age } = marker;
    const attack = marker.kind === "attackMove";
    const p = mapToScreen(cam, cell.x + 0.5, cell.y + 0.5);
    const radius = cam.cellPx * (0.15 + 0.3 * age);
    ctx.globalAlpha = 1 - age;
    ctx.strokeStyle = attack ? ATTACK_MOVE_MARKER : MOVE_MARKER;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
    if (attack) {
      const tick = cam.cellPx * 0.25;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        ctx.moveTo(p.x + dx * radius, p.y + dy * radius);
        ctx.lineTo(p.x + dx * (radius + tick), p.y + dy * (radius + tick));
      }
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  /** A line of text in a dark box at the bottom middle of the Map view. */
  private drawHint(text: string, mapView: Size): void {
    const { ctx } = this;
    ctx.font = "bold 14px system-ui, sans-serif";
    const w = Math.min(mapView.width - 16, ctx.measureText(text).width + 24);
    const x = Math.round((mapView.width - w) / 2);
    const y = mapView.height - 44;
    ctx.fillStyle = HUD_BG;
    ctx.fillRect(x, y, w, 30);
    ctx.fillStyle = ATTACK_MOVE_MARKER;
    ctx.fillRect(x, y, 3, 30);
    ctx.fillStyle = HUD_TEXT;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, mapView.width / 2, y + 15, w - 16);
  }

  private drawDragBox(a: { x: number; y: number }, b: { x: number; y: number }): void {
    const { ctx } = this;
    const x = Math.min(a.x, b.x);
    const y = Math.min(a.y, b.y);
    const w = Math.abs(a.x - b.x);
    const h = Math.abs(a.y - b.y);
    ctx.fillStyle = DRAG_BOX_FILL;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = DRAG_BOX_LINE;
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, w, h);
  }

  private drawHud(view: PlayerView, screen: Size): void {
    const { ctx } = this;
    const text = `Credits ${view.credits}`;
    ctx.font = "bold 15px system-ui, sans-serif";
    const w = ctx.measureText(text).width + 20;
    ctx.fillStyle = HUD_BG;
    ctx.fillRect(screen.width - w - 8, 8, w, 28);
    ctx.fillStyle = HUD_TEXT;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText(text, screen.width - 18, 22);
  }
}
