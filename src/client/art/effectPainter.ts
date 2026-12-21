import { PLAYER_IDS, type PlayerId, TICKS_PER_SECOND, UNIT_STATS, type UnitKind } from "../../sim";
import type { Effect, Mark } from "../presentation";
import { ART } from "./artPalette";
import { FACINGS } from "./buildingArt";
import { hash2 } from "./hash";
import {
  type BlastName,
  BLASTS,
  blastSize,
  FALL_FRAMES,
  FALL_PX,
  HEAL_FRAMES,
  HEAL_PX,
  firesShells,
  impactBlast,
  isRocket,
  MARK_FADE_SECONDS,
  MUZZLE_FRAMES,
  MUZZLE_PX,
  MUZZLE_REACH,
  paintBlast,
  paintBody,
  paintFall,
  paintHeal,
  paintMuzzle,
  paintRepair,
  paintRubble,
  paintSold,
  paintWreck,
  REPAIR_FRAMES,
  REPAIR_PX,
  SOLD_FRAMES,
  SOLD_PX,
  type Weapon,
  WRECK_PX,
} from "./effectArt";
import type { PixelBuffer } from "./pixelBuffer";
import { toCanvas } from "./pixelWorld";
import { ART_CELL_PX } from "./terrainArt";

// Draws the presentation's effects and marks into the pixel world. Every
// picture is painted once at startup into a strip of frames; drawing one copies
// a square of its strip, so a big fight costs a few hundred small copies.

const WEAPONS: readonly Weapon[] = ["rifle", "raiderGun", "turretCannon", "tankCannon", "rocketLauncher"];
/** The kinds that leave a wreck: read from the class, so a new Vehicle gets its wreck without a change here. */
const VEHICLES = (Object.keys(UNIT_STATS) as UnitKind[]).filter((kind) => UNIT_STATS[kind].class === "vehicle");
const U = ART_CELL_PX;

/** How many steps a mark's fade-out takes: whole steps suit the pixel look better than a smooth fade. */
const FADE_STEPS = 6;
/** How much of its flight a tracer's streak covers, by weapon: the rifle's is a short dash, the cannon's a shell. */
const STREAK_PX: Readonly<Record<Weapon, number>> = { rifle: 6, raiderGun: 8, turretCannon: 3, tankCannon: 4, rocketLauncher: 4 };
/** How strongly the line a round has flown still shows behind it, so the eye can follow who shot whom. */
const WAKE_ALPHA = 0.3;

/** Buffers of one size side by side in one canvas: `columns` across, as many rows as it takes. */
function strip(cells: readonly PixelBuffer[], columns: number): HTMLCanvasElement {
  const size = cells[0]!.width;
  const canvas = document.createElement("canvas");
  canvas.width = columns * size;
  canvas.height = Math.ceil(cells.length / columns) * size;
  const c = canvas.getContext("2d")!;
  for (const [i, buf] of cells.entries()) c.drawImage(toCanvas(buf), (i % columns) * size, Math.floor(i / columns) * size);
  return canvas;
}

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

export class EffectPainter {
  /** Each blast's frames, left to right. */
  private readonly blasts = new Map<BlastName, HTMLCanvasElement>();
  /** Per weapon: facings across, frames down. */
  private readonly muzzles = new Map<Weapon, HTMLCanvasElement>();
  /** Per Player: the fall's frames across; the mirrored fall on the second row. */
  private readonly falls = new Map<PlayerId, HTMLCanvasElement>();
  /** Per Player: the two ways a body lies. */
  private readonly bodies = new Map<PlayerId, HTMLCanvasElement>();
  /** Per vehicle: facings across. */
  private readonly wrecks = new Map<UnitKind, HTMLCanvasElement>();
  /** The heal effect's frames, then the repair effect's, each left to right. */
  private readonly heal = strip(range(HEAL_FRAMES).map(paintHeal), HEAL_FRAMES);
  private readonly repair = strip(range(REPAIR_FRAMES).map(paintRepair), REPAIR_FRAMES);
  private readonly sold = strip(range(SOLD_FRAMES).map(paintSold), SOLD_FRAMES);
  /** By footprint, made the first time a Building of that size is destroyed. */
  private readonly rubble = new Map<string, HTMLCanvasElement>();

  constructor() {
    for (const name of Object.keys(BLASTS) as BlastName[]) {
      const frames = BLASTS[name].frames;
      this.blasts.set(name, strip(range(frames).map((f) => paintBlast(name, f)), frames));
    }
    for (const weapon of WEAPONS) {
      const cells = range(MUZZLE_FRAMES).flatMap((frame) => range(FACINGS).map((facing) => paintMuzzle(weapon, facing, frame)));
      this.muzzles.set(weapon, strip(cells, FACINGS));
    }
    for (const owner of PLAYER_IDS) {
      const cells = [false, true].flatMap((flip) => range(FALL_FRAMES).map((f) => paintFall(owner, f, flip)));
      this.falls.set(owner, strip(cells, FALL_FRAMES));
      this.bodies.set(owner, strip([paintBody(owner, false), paintBody(owner, true)], 2));
    }
    for (const kind of VEHICLES) {
      this.wrecks.set(kind, strip(range(FACINGS).map((facing) => paintWreck(kind, facing)), FACINGS));
    }
  }

  /** Wrecks, bodies and rubble, into the pixel world's ground layer (under the fog). `time` is game time in Ticks. */
  drawMarks(art: CanvasRenderingContext2D, marks: readonly Mark[], time: number): void {
    const fadeTicks = MARK_FADE_SECONDS * TICKS_PER_SECOND;
    for (const m of marks) {
      const left = (m.end - time) / fadeTicks;
      if (left <= 0) continue;
      art.globalAlpha = left >= 1 ? 1 : Math.ceil(left * FADE_STEPS) / FADE_STEPS;
      const x = Math.round(m.at.x * U);
      const y = Math.round(m.at.y * U);
      if (m.kind === "rubble") {
        const key = `${m.width}x${m.height}`;
        let sprite = this.rubble.get(key);
        if (!sprite) {
          sprite = toCanvas(paintRubble(m.width, m.height));
          this.rubble.set(key, sprite);
        }
        art.drawImage(sprite, x - sprite.width / 2, y - sprite.height / 2);
      } else if (m.kind === "wreck" && m.unit) {
        const S = WRECK_PX;
        art.drawImage(this.wrecks.get(m.unit)!, m.facing * S, 0, S, S, x - S / 2, y - S / 2, S, S);
      } else {
        const S = FALL_PX;
        art.drawImage(this.bodies.get(m.owner)!, fallsLeft(m.facing) ? S : 0, 0, S, S, x - S / 2, y - S / 2 + 1, S, S);
      }
    }
    art.globalAlpha = 1;
  }

  /**
   * Flashes, tracers, blasts, falling Riflemen, Heals and Repairs, into the pixel world's
   * layer above the fog. `time` is game time in Ticks. `inSight` says how
   * much of each effect the Fog of War lets through right now (0 none, 1
   * all; for a tracer, the share of its flight from the barrel): this layer
   * is not dimmed by the fog, so what the fog hides must not be drawn on it.
   */
  drawEffects(art: CanvasRenderingContext2D, effects: readonly Effect[], time: number, inSight: (e: Effect) => number): void {
    for (const e of effects) {
      if (time < e.start || time >= e.end) continue;
      const seen = inSight(e);
      if (seen <= 0) continue;
      const progress = (time - e.start) / (e.end - e.start);
      const x = e.at.x * U;
      const y = e.at.y * U;
      switch (e.kind) {
        case "muzzle": {
          const weapon = e.weapon ?? "rifle";
          const angle = (e.facing / FACINGS) * Math.PI * 2;
          const S = MUZZLE_PX;
          const mx = Math.round(x + Math.cos(angle) * MUZZLE_REACH[weapon]);
          const my = Math.round(y + Math.sin(angle) * MUZZLE_REACH[weapon]);
          const frame = Math.min(MUZZLE_FRAMES - 1, Math.floor(progress * MUZZLE_FRAMES));
          const half = (S - 1) / 2;
          art.drawImage(this.muzzles.get(weapon)!, e.facing * S, frame * S, S, S, mx - half, my - half, S, S);
          break;
        }
        case "tracer":
          this.drawTracer(art, e, progress, seen);
          break;
        case "impact":
          this.drawBlast(art, impactBlast(e.weapon), x, y, progress);
          break;
        case "smallExplosion":
        case "bigExplosion":
          this.drawBlast(art, e.kind, x, y, progress);
          break;
        case "fall": {
          const S = FALL_PX;
          const frame = Math.min(FALL_FRAMES - 1, Math.floor(progress * FALL_FRAMES));
          art.drawImage(
            this.falls.get(e.owner)!,
            frame * S,
            fallsLeft(e.facing) ? S : 0,
            S,
            S,
            Math.round(x) - S / 2,
            Math.round(y) - S / 2 + 1,
            S,
            S,
          );
          break;
        }
        case "heal": {
          const S = HEAL_PX;
          const frame = Math.min(HEAL_FRAMES - 1, Math.floor(progress * HEAL_FRAMES));
          // The sprite's bottom rows sit just under the Unit's middle, so the motes rise past its shoulders and head.
          art.drawImage(this.heal, frame * S, 0, S, S, Math.round(x - S / 2), Math.round(y) - S + 4, S, S);
          break;
        }
        case "repair": {
          const S = REPAIR_PX;
          const frame = Math.min(REPAIR_FRAMES - 1, Math.floor(progress * REPAIR_FRAMES));
          art.drawImage(this.repair, frame * S, 0, S, S, Math.round(x - S / 2), Math.round(y - S / 2), S, S);
          break;
        }
        case "sold": {
          const S = SOLD_PX;
          const frame = Math.min(SOLD_FRAMES - 1, Math.floor(progress * SOLD_FRAMES));
          art.drawImage(this.sold, frame * S, 0, S, S, Math.round(x - S / 2), Math.round(y - S / 2), S, S);
          break;
        }
      }
    }
  }

  private drawBlast(art: CanvasRenderingContext2D, name: BlastName, x: number, y: number, progress: number): void {
    const shape = BLASTS[name];
    const S = blastSize(shape);
    const frame = Math.min(shape.frames - 1, Math.floor(progress * shape.frames));
    art.drawImage(this.blasts.get(name)!, frame * S, 0, S, S, Math.round(x - S / 2), Math.round(y - S / 2), S, S);
  }

  /**
   * A rocket on its way: a pale body with a bright nose, a short flame behind
   * it, and a ragged trail of smoke back to the launcher that hangs for the
   * whole flight. `from`, `tail`, `head` and `limit` are distances along the
   * flight in art pixels; nothing is drawn past `limit`, where Fog of War begins.
   */
  private drawRocket(
    art: CanvasRenderingContext2D,
    ax: number,
    ay: number,
    ux: number,
    uy: number,
    from: number,
    tail: number,
    head: number,
    limit: number,
  ): void {
    const flameFrom = Math.max(from, tail - ROCKET_FLAME_PX);
    art.fillStyle = ART.smoke[3];
    for (let d = from; d < Math.min(flameFrom, limit); d++) {
      // Thinner the farther back, and a pixel to one side or the other, so the trail drifts and is no ruled line.
      const drift = Math.round((hash2(Math.floor(ax + d), Math.floor(ay), 31) - 0.5) * 2);
      art.globalAlpha = 0.25 + 0.4 * ((d - from) / Math.max(1, flameFrom - from));
      art.fillRect(Math.round(ax + ux * d - uy * drift), Math.round(ay + uy * d + ux * drift), 1, 1);
    }
    art.globalAlpha = 1;
    for (let d = flameFrom; d < Math.min(tail, limit); d++) {
      art.fillStyle = tail - d < 1.5 ? ART.fire[2] : ART.fire[1];
      art.fillRect(Math.round(ax + ux * d), Math.round(ay + uy * d), 1, 1);
    }
    for (let d = tail; d <= head; d++) {
      art.fillStyle = head - d < 1 ? ART.launcher.nose : ART.launcher.tube;
      const px = Math.round(ax + ux * d);
      const py = Math.round(ay + uy * d);
      art.fillRect(px - 1, py - 1, 2, 2);
    }
  }

  /**
   * A bright streak flying from the barrel to the target: a few pixels, drawn
   * straight into the layer. Nothing is drawn past `seen` of the way there.
   */
  private drawTracer(art: CanvasRenderingContext2D, e: Effect, progress: number, seen: number): void {
    const weapon = e.weapon ?? "rifle";
    const dx = (e.to.x - e.at.x) * U;
    const dy = (e.to.y - e.at.y) * U;
    const length = Math.hypot(dx, dy);
    if (length < 1) return;
    const ux = dx / length;
    const uy = dy / length;
    const from = Math.min(length, MUZZLE_REACH[weapon]);
    // The head reaches the target as the tracer's time runs out, when the impact takes over.
    const flown = from + (length - from) * Math.min(1, progress * 1.1);
    // The round flies on into the fog; only the drawing stops at its edge.
    const limit = length * seen;
    const head = Math.min(flown, limit);
    const streak = STREAK_PX[weapon];
    const tail = Math.max(from, flown - streak);
    const ax = e.at.x * U;
    const ay = e.at.y * U;
    if (isRocket(weapon)) {
      this.drawRocket(art, ax, ay, ux, uy, from, Math.max(from, flown - streak), head, limit);
      return;
    }
    const shell = firesShells(weapon);
    // The cannon's shell trails smoke all the way back to the gun; a bullet leaves a faint bright wake.
    art.globalAlpha = shell ? 0.5 : WAKE_ALPHA;
    art.fillStyle = shell ? ART.smoke[3] : ART.fire[2];
    for (let d = from; d < Math.min(tail, limit); d += shell ? 2 : 1) {
      art.fillRect(Math.round(ax + ux * d), Math.round(ay + uy * d), 1, 1);
    }
    art.globalAlpha = 1;
    for (let d = tail; d <= head; d++) {
      const nearHead = flown - d < 2;
      art.fillStyle = nearHead ? ART.fire[3] : weapon === "rifle" ? ART.fire[2] : ART.fire[1];
      const px = Math.round(ax + ux * d);
      const py = Math.round(ay + uy * d);
      if (shell) art.fillRect(px - 1, py - 1, 2, 2);
      else art.fillRect(px, py, 1, 1);
    }
    if (weapon === "raiderGun") {
      // A second round behind the first: the Raider's gun fires bursts.
      art.fillStyle = ART.fire[2];
      const second = Math.min(flown - streak - 4, limit);
      for (let d = Math.max(from, flown - streak - 7); d <= second; d++) art.fillRect(Math.round(ax + ux * d), Math.round(ay + uy * d), 1, 1);
    }
  }
}

/** How far behind a rocket its flame reaches, in art pixels. */
const ROCKET_FLAME_PX = 3;

/** A Rifleman facing left of straight up or down falls to the left, so the fallen do not all lie the same way. */
function fallsLeft(facing: number): boolean {
  return facing > FACINGS / 4 && facing <= (FACINGS * 3) / 4;
}
