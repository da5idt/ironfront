import { type EntityId, PLAYER_IDS, type PlayerId, TICKS_PER_SECOND, UNIT_STATS, type UnitKind, type UnitView } from "../../sim";
import { ART } from "./artPalette";
import { FACINGS } from "./buildingArt";
import { hash2 } from "./hash";
import type { PixelBuffer } from "./pixelBuffer";
import { toCanvas } from "./pixelWorld";
import { DAMAGED_BELOW, UNIT_FRAMES, UNIT_SPRITE_PX, unitSprite } from "./spriteSheet";
import { ART_CELL_PX } from "./terrainArt";
import { unitFrame } from "./unitArt";

// Draws Units into the pixel world from the sprite sheet. Each kind and Player
// gets one canvas holding every facing and frame, made once at startup;
// drawing a Unit copies one square of it.

const KINDS = Object.keys(UNIT_STATS) as UnitKind[];
const S = UNIT_SPRITE_PX;

/** On its button a Vehicle is side-on, where its shape is plainest; Infantry look out of the picture. */
const ICON_FACING: Readonly<Record<UnitKind, number>> = { rifleman: 2, medic: 2, mechanic: 2, raider: 0, harvester: 0, troopCarrier: 0, tank: 0, rocketGunner: 2 };

/** What the painter needs to know of how a Unit is shown; the presentation module's UnitLook fits. */
export interface UnitPose {
  readonly facing: number;
  readonly frame: number;
  /** Which of the FACINGS its turret points, for a kind that has one. */
  readonly aim: number;
}

/** Facings run across the sheet; frames run down it, the damaged ones below the whole ones. */
function sheetOf(kind: UnitKind, owner: PlayerId): HTMLCanvasElement {
  const sprite = unitSprite(kind, owner);
  const frames = UNIT_FRAMES[kind];
  const sheet = document.createElement("canvas");
  sheet.width = FACINGS * S;
  sheet.height = frames * 2 * S;
  const c = sheet.getContext("2d")!;
  for (let facing = 0; facing < FACINGS; facing++) {
    for (let frame = 0; frame < frames; frame++) {
      c.drawImage(toCanvas(sprite.frames[facing]![frame]!), facing * S, frame * S);
      c.drawImage(toCanvas(sprite.damaged[facing]![frame]!), facing * S, (frames + frame) * S);
    }
  }
  return sheet;
}

/** A kind's turret for every facing, side by side; null for a kind with none. */
function turretsOf(kind: UnitKind, owner: PlayerId): HTMLCanvasElement | null {
  const { turret } = unitSprite(kind, owner);
  if (!turret) return null;
  const sheet = document.createElement("canvas");
  sheet.width = FACINGS * S;
  sheet.height = S;
  const c = sheet.getContext("2d")!;
  for (const [facing, buf] of turret.entries()) c.drawImage(toCanvas(buf), facing * S, 0);
  return sheet;
}

/** The Unit's still picture cut down to what is painted, so a button can show it as large as fits. */
function iconOf(kind: UnitKind, owner: PlayerId): HTMLCanvasElement {
  const sprite = unitSprite(kind, owner);
  // A turret is part of the picture: laid over the hull, in line with it.
  const buf = withTurret(sprite.frames[ICON_FACING[kind]]![unitFrame(kind, null, 0)]!, sprite.turret?.[ICON_FACING[kind]] ?? null);
  let x0 = S;
  let y0 = S;
  let x1 = 0;
  let y1 = 0;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      if (buf.data[(y * S + x) * 4 + 3] === 0) continue;
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
  }
  const icon = document.createElement("canvas");
  icon.width = x1 - x0 + 1;
  icon.height = y1 - y0 + 1;
  icon.getContext("2d")!.drawImage(toCanvas(buf), -x0, -y0);
  return icon;
}

/** The hull with its turret's painted pixels over it; the hull itself when there is no turret. */
function withTurret(hull: PixelBuffer, turret: PixelBuffer | null): PixelBuffer {
  if (!turret) return hull;
  const data = new Uint8ClampedArray(hull.data);
  for (let i = 0; i < data.length; i += 4) {
    if (turret.data[i + 3] === 0) continue;
    for (let c = 0; c < 4; c++) data[i + c] = turret.data[i + c]!;
  }
  return { width: hull.width, height: hull.height, data };
}

/** Top of the Map first. */
const byRow = (a: UnitView, b: UnitView): number => a.y - b.y;

export class UnitPainter {
  /** By kind, then by Player (a PlayerId is its index): looked up for every Unit in every frame, so no key is built. */
  private readonly sheets = new Map<UnitKind, readonly HTMLCanvasElement[]>();
  private readonly icons = new Map<UnitKind, readonly HTMLCanvasElement[]>();
  /** Only the kinds with a turret are here. */
  private readonly turrets = new Map<UnitKind, readonly HTMLCanvasElement[]>();
  /** The Units of the frame in drawing order; kept between frames so sorting them makes no new list each time. */
  private readonly ordered: UnitView[] = [];

  constructor() {
    for (const kind of KINDS) {
      this.sheets.set(kind, PLAYER_IDS.map((owner) => sheetOf(kind, owner)));
      this.icons.set(kind, PLAYER_IDS.map((owner) => iconOf(kind, owner)));
      const turrets = PLAYER_IDS.map((owner) => turretsOf(kind, owner));
      if (turrets.every((t) => t !== null)) this.turrets.set(kind, turrets);
    }
  }

  /** The Unit's still picture, for a button. */
  icon(kind: UnitKind, owner: PlayerId): HTMLCanvasElement {
    return this.icons.get(kind)![owner]!;
  }

  /**
   * All Units of a view, into a layer of the pixel world above the fog.
   * `alpha` (0..1) is how far the frame is between the last Tick and the
   * next, `time` is game time in Ticks, and `poses` says how each Unit is
   * shown. A Unit with no pose yet has turned up since the last Tick was
   * shown (the Harvester that comes with a Refinery just placed) and is
   * drawn from the next Tick on, a twentieth of a second later.
   */
  draw(
    art: CanvasRenderingContext2D,
    units: readonly UnitView[],
    alpha: number,
    time: number,
    poses: ReadonlyMap<EntityId, UnitPose>,
  ): void {
    const U = ART_CELL_PX;
    const seconds = time / TICKS_PER_SECOND;
    // Top of the Map first, so a Unit standing lower overlaps the one behind it.
    const { ordered } = this;
    ordered.length = 0;
    for (const u of units) ordered.push(u);
    ordered.sort(byRow);
    for (const u of ordered) {
      const shown = poses.get(u.id);
      if (!shown) continue;
      const damaged = u.hp < u.maxHp * DAMAGED_BELOW;
      const frames = UNIT_FRAMES[u.kind];
      const row = shown.frame + (damaged ? frames : 0);
      const cx = Math.round((u.prevX + (u.x - u.prevX) * alpha) * U);
      const cy = Math.round((u.prevY + (u.y - u.prevY) * alpha) * U);
      art.drawImage(
        this.sheets.get(u.kind)![u.owner]!,
        shown.facing * S,
        row * S,
        S,
        S,
        cx - S / 2,
        cy - S / 2,
        S,
        S,
      );
      const turret = this.turrets.get(u.kind)?.[u.owner];
      if (turret) art.drawImage(turret, shown.aim * S, 0, S, S, cx - S / 2, cy - S / 2, S, S);
      if (damaged && UNIT_STATS[u.kind].class === "vehicle") this.drawSmoke(art, cx, cy, seconds, u.id);
    }
    art.globalAlpha = 1;
  }

  /** A thin trail of smoke off a damaged Vehicle: a few pixels that rise, drift and thin out. */
  private drawSmoke(art: CanvasRenderingContext2D, cx: number, cy: number, seconds: number, id: EntityId): void {
    for (let i = 0; i < 3; i++) {
      const age = (seconds * 0.9 + i / 3 + hash2(id, i, 5)) % 1;
      art.globalAlpha = 0.7 * (1 - age);
      art.fillStyle = ART.smoke[age < 0.4 ? 1 : age < 0.75 ? 2 : 3];
      const size = age < 0.5 ? 1 : 2;
      art.fillRect(cx - 1 + Math.round(age * 3 + hash2(i, id, 6) * 2), cy - 2 - Math.round(age * 8), size, size);
    }
    art.globalAlpha = 1;
  }
}
