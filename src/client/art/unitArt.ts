import { isInfantry, type PlayerId, UNIT_STATS, type UnitKind } from "../../sim";
import { ART, type Ramp } from "./artPalette";
import { FACINGS } from "./buildingArt";
import { hash2 } from "./hash";
import { createPixelBuffer, type PixelBuffer, pixelAt, setPixel } from "./pixelBuffer";

// The Units, painted in code (ADR 0003), in the Buildings' style: dark
// outlines, three-step ramps, light from the top left. The Vehicles are
// built from blocks in the vehicle's own space and turned to each facing, so
// the light stays put while the vehicle turns under it. Infantry stand
// upright in every facing: the Rifleman shows the way he faces with his rifle
// and face, the Medic with its face and the satchel it carries in front, the
// Mechanic with its face and the tool in its hand, the Rocket Gunner with
// its face and the launcher on its shoulder.
// Painted once at startup by the sprite sheet; nothing here runs per frame.

/** Side of every Unit's square sprite; its middle sits on the Unit's position. */
export const UNIT_SPRITE_PX = 20;
/** How full a Harvester's bin can look: empty, part full, full. */
export const HARVESTER_LOADS = 3;
/** Cells a Unit covers per step of its walk or wheel cycle. */
export const STEP_CELLS = 0.15;
/** Steps in the cycle: Infantry go left, together, right, together. */
export const STEP_PHASES = 4;
/** Two tread positions are enough for wheels and tracks to read as turning. */
const WHEEL_FRAMES = 2;

const ON_FOOT_STAND = 0;
const ON_FOOT_CYCLE = [1, ON_FOOT_STAND, 2, ON_FOOT_STAND] as const;
/** A stand and two strides. */
const ON_FOOT_FRAMES = 3;

/** Frames per facing: a stand and two strides on foot; a Raider's or Troop Carrier's wheels; a Harvester's tracks for each load. */
export const UNIT_FRAMES: Readonly<Record<UnitKind, number>> = {
  rifleman: ON_FOOT_FRAMES,
  medic: ON_FOOT_FRAMES,
  mechanic: ON_FOOT_FRAMES,
  raider: WHEEL_FRAMES,
  harvester: HARVESTER_LOADS * WHEEL_FRAMES,
  troopCarrier: WHEEL_FRAMES,
  tank: WHEEL_FRAMES,
  rocketGunner: ON_FOOT_FRAMES,
};

/**
 * True for a kind whose gun is on a turret: a sprite of its own, laid over
 * the hull, that turns to what it fires at while the hull faces the way it drives.
 */
export function hasTurret(kind: UnitKind): boolean {
  return kind === "tank";
}

/**
 * Which frame shows. `phase` is how far through its step cycle a moving Unit
 * is (0..STEP_PHASES - 1), or null when it stands; `load` is a Harvester's.
 */
export function unitFrame(kind: UnitKind, phase: number | null, load: number): number {
  switch (kind) {
    case "rifleman":
    case "medic":
    case "mechanic":
    case "rocketGunner":
      return phase === null ? ON_FOOT_STAND : ON_FOOT_CYCLE[phase % STEP_PHASES]!;
    case "raider":
    case "troopCarrier":
    case "tank":
      return phase === null ? 0 : phase % WHEEL_FRAMES;
    case "harvester":
      return load * WHEEL_FRAMES + (phase === null ? 0 : phase % WHEEL_FRAMES);
  }
}

const C = ART.concrete;
const K = C[0];
const { glass, khaki, hazard, ore, smoke, skin, ward, aid, hardHat, overalls, flakVest, launcher } = ART;

/** How dark the shadow a Unit casts on the ground is (0..255). */
const SHADOW_ALPHA = 90;
/** Share of a damaged Unit's pixels that are scorched black, and that are sooted. */
const SCORCHED = 0.1;
const SOOTED = 0.24;

const flat = (colour: string): Ramp => ({ dark: colour, mid: colour, light: colour });
const STEEL: Ramp = { dark: C[2], mid: C[4], light: C[6] };
const DECK: Ramp = { dark: C[1], mid: C[3], light: C[5] };
const GUNMETAL: Ramp = { dark: K, mid: C[2], light: C[4] };
const TYRE_A: Ramp = { dark: K, mid: C[1], light: C[2] };
const TYRE_B: Ramp = { dark: C[1], mid: C[2], light: C[3] };
const HOLD: Ramp = { dark: K, mid: C[1], light: C[1] };

/** One block of a vehicle, in the vehicle's own space: x runs forward from its middle, y to its right, in art pixels. */
interface Part {
  /** Height off the ground; a higher block hides a lower one and catches the light on its top-left edges. */
  readonly z: number;
  has(x: number, y: number): boolean;
  /** The block's colours, which may change across it (treads, heaped Ore). */
  ramp(x: number, y: number): Ramp;
}

const block = (z: number, x0: number, x1: number, halfWidth: number, ramp: Ramp): Part => ({
  z,
  has: (x, y) => x >= x0 && x <= x1 && Math.abs(y) <= halfWidth,
  ramp: () => ramp,
});

/** Treads that shift half a pitch between the two wheel frames. */
const treads = (roll: number) => (x: number): Ramp => (Math.floor(x + 20 + roll) % 2 === 0 ? TYRE_A : TYRE_B);

/** Raider: a low wedge on four open wheels, with a gun on a ring mount behind the windscreen. */
function raiderParts(colours: Ramp, roll: number): Part[] {
  const tread = treads(roll);
  return [
    {
      z: 0,
      // The tyres stand just proud of the body: enough to show as wheels, not enough to break the wedge.
      has: (x, y) => ((x >= -5.8 && x <= -2.4) || (x >= 1.8 && x <= 5.2)) && Math.abs(y) >= 2.4 && Math.abs(y) <= 4,
      ramp: tread,
    },
    // The body narrows to the nose, which is what makes it read as fast.
    { z: 1, has: (x, y) => x >= -6.2 && x <= 6.8 && Math.abs(y) <= 3.1 - Math.max(0, x - 2.2) * 0.42, ramp: () => colours },
    block(2, -5.2, -0.4, 2.1, DECK),
    block(2, 0.2, 2.2, 2.2, glass),
    { z: 3, has: (x, y) => (x + 2.8) ** 2 + y ** 2 <= 1.8 ** 2, ramp: () => GUNMETAL },
  ];
}

/** Harvester: a heavy tracked hull, an open bin behind the cab and a striped scoop across the front. */
function harvesterParts(colours: Ramp, roll: number, load: number): Part[] {
  const tread = treads(roll);
  const heap = (x: number, y: number): Ramp => {
    const h = hash2(Math.floor(x + 20), Math.floor(y + 20), 61);
    return flat(h < 0.3 ? ore.light : h < 0.55 ? ore.dark : ore.mid);
  };
  const inHold = (x: number, y: number) => x >= -5.3 && x <= 0.8 && Math.abs(y) <= 2.6;
  const parts: Part[] = [
    { z: 0, has: (x, y) => x >= -7.2 && x <= 6.4 && Math.abs(y) >= 3 && Math.abs(y) <= 5.2, ramp: tread },
    block(1, -6.6, 7, 3.7, STEEL),
    {
      z: 1,
      has: (x, y) => x >= 7 && x <= 8.4 && Math.abs(y) <= 4.6,
      ramp: (_x, y) => flat(Math.floor(y + 20) % 2 === 0 ? hazard.yellow : hazard.black),
    },
    // The bin's rim is a ring, so the hold (or the Ore in it) shows inside.
    { z: 3, has: (x, y) => x >= -6.4 && x <= 1.9 && Math.abs(y) <= 3.7 && !inHold(x, y), ramp: () => colours },
    { z: 2, has: inHold, ramp: () => HOLD },
    block(4, 3, 6.6, 2.9, colours),
    block(5, 4.9, 6.1, 2.2, glass),
  ];
  // Part full: Ore lies in the back of the bin, below its rim. Full: it heaps over the rim.
  if (load === 1) parts.push({ z: 2.5, has: (x, y) => inHold(x, y) && x <= -1.9, ramp: heap });
  if (load >= 2) parts.push({ z: 3.5, has: inHold, ramp: heap });
  return parts;
}

/** How far ahead of the Troop Carrier's middle its gun cupola sits, in art pixels. */
const CUPOLA_AHEAD = 2.4;

/**
 * Troop Carrier: a slab-sided armoured box. Its six wheels sit inside the
 * hull's outline, under the side plates, so the silhouette is one plain
 * rectangle where the Raider is a wedge on open wheels and the Harvester a
 * hull between tracks with a scoop. A flat roof with one wide hatch, a khaki
 * bedroll strapped across the back and a small gun cupola near the front.
 */
function troopCarrierParts(colours: Ramp, roll: number): Part[] {
  const tread = treads(roll);
  const wheelAt = (x: number) => (x >= -5.3 && x <= -3.1) || (x >= -1.2 && x <= 1) || (x >= 3 && x <= 5.2);
  return [
    block(1, -6.2, 6, 3.8, colours),
    // Level with the hull, not under it: the wheels show as dark arches cut into the side plates.
    { z: 1, has: (x, y) => wheelAt(x) && Math.abs(y) >= 2.8 && Math.abs(y) <= 3.8, ramp: tread },
    block(2, -4.8, 4.4, 2, DECK),
    block(2.5, -3.6, -0.4, 1.4, STEEL),
    block(2.5, -6, -4.8, 2.8, khaki),
    block(2, 4.4, 5.2, 2, glass),
    { z: 3, has: (x, y) => (x - CUPOLA_AHEAD) ** 2 + y ** 2 <= 1.6 ** 2, ramp: () => GUNMETAL },
  ];
}

/**
 * Tank: a broad hull between two full-length tracks, wider and longer than
 * a Raider. The tracks are its outline down both sides, where the Troop
 * Carrier's side plates are in its Player's colour and the Harvester carries
 * a bin and a scoop. An engine grille at the back, and a steel deck with a dark ring amidships
 * for the turret, which is a sprite of its own (paintTankTurret).
 */
function tankParts(colours: Ramp, roll: number): Part[] {
  const tread = treads(roll);
  return [
    { z: 0, has: (x, y) => x >= -6.8 && x <= 6.8 && Math.abs(y) >= 2.7 && Math.abs(y) <= 4.7, ramp: tread },
    block(1, -6.2, 6.2, 2.9, colours),
    // A bare steel deck amidships, so the turret in its Player's colour stands out from the hull under it.
    block(1.2, -2.6, 3.2, 2, DECK),
    // The grille's slats run across the hull.
    { z: 1.5, has: (x, y) => x >= -5.6 && x <= -3.4 && Math.abs(y) <= 2, ramp: (x) => (Math.floor(x + 20) % 2 === 0 ? HOLD : STEEL) },
    { z: 1.5, has: (x, y) => x ** 2 + y ** 2 <= 2.9 ** 2, ramp: () => GUNMETAL },
  ];
}

/** How far from the turret's middle the Tank's cannon reaches, in art pixels: well past a Raider's gun, and inside the sprite at every facing. */
const CANNON_REACH = 7.5;

/**
 * The Tank's turret facing one of the 16 ways: a squat block in its Player's
 * colours with a hatch, and a long cannon. It is centred on the sprite's
 * middle, where the hull's ring is, so it turns on the spot.
 */
export function paintTankTurret(owner: PlayerId, facing: number): PixelBuffer {
  const buf = createPixelBuffer(UNIT_SPRITE_PX, UNIT_SPRITE_PX);
  const way = ((facing % FACINGS) + FACINGS) % FACINGS;
  const colours = ART.player[owner];
  const parts: Part[] = [
    // Cut off at the front corners, so it reads as a turret and not a second hull.
    { z: 1, has: (x, y) => x >= -2.6 && x <= 2.4 && Math.abs(y) <= 2.4 - Math.max(0, x - 0.8) * 0.6, ramp: () => colours },
    { z: 2, has: (x, y) => (x + 1) ** 2 + y ** 2 <= 1.1 ** 2, ramp: () => GUNMETAL },
  ];
  paintParts(buf, parts, way);
  for (const [x, y] of ray(way, 2.4, CANNON_REACH)) setPixel(buf, x, y, ART.steelShine);
  outline(buf);
  return buf;
}

/** Points across one pixel that are tested against the blocks, so a turned edge lands on the nearer side. */
const SAMPLES = [-1 / 3, 0, 1 / 3];

/**
 * Turns the blocks to the facing and paints them, lit from the top left: an
 * edge that drops away up or to the left is light, one that drops away down
 * or to the right is dark.
 */
function paintParts(buf: PixelBuffer, parts: readonly Part[], facing: number): void {
  const N = UNIT_SPRITE_PX;
  const a = (facing / FACINGS) * Math.PI * 2;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const top = (x: number, y: number): Part | null => {
    // Into the vehicle's own space: forward along the facing, right across it.
    const lx = x * cos + y * sin;
    const ly = -x * sin + y * cos;
    let best: Part | null = null;
    for (const p of parts) if (p.has(lx, ly) && (!best || p.z >= best.z)) best = p;
    return best;
  };
  const height = new Float32Array(N * N).fill(-1);
  const ramps: (Ramp | null)[] = new Array<Ramp | null>(N * N).fill(null);
  for (let py = 0; py < N; py++) {
    for (let px = 0; px < N; px++) {
      const x = px + 0.5 - N / 2;
      const y = py + 0.5 - N / 2;
      const hits: Part[] = [];
      for (const sy of SAMPLES) {
        for (const sx of SAMPLES) {
          const p = top(x + sx, y + sy);
          if (p) hits.push(p);
        }
      }
      // Under half covered: the pixel stays clear, which keeps turned edges from growing.
      if (hits.length < 5) continue;
      let part = top(x, y);
      if (!part) part = hits.reduce((m, p) => (hits.filter((h) => h === p).length > hits.filter((h) => h === m).length ? p : m));
      height[py * N + px] = part.z;
      ramps[py * N + px] = part.ramp(x * cos + y * sin, -x * sin + y * cos);
    }
  }
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= N || y >= N ? -1 : height[y * N + x]!);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const ramp = ramps[y * N + x];
      if (!ramp) continue;
      const h = at(x, y);
      const lit = at(x - 1, y) < h || at(x, y - 1) < h;
      const shaded = at(x + 1, y) < h || at(x, y + 1) < h;
      setPixel(buf, x, y, lit === shaded ? ramp.mid : lit ? ramp.light : ramp.dark);
    }
  }
}

/** A dark line round everything painted so far, as on the Buildings. */
function outline(buf: PixelBuffer): void {
  const N = buf.width;
  const edge: [number, number][] = [];
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      if (pixelAt(buf, x, y) !== null) continue;
      const beside = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
        const nx = x + dx!;
        const ny = y + dy!;
        return nx >= 0 && ny >= 0 && nx < N && ny < N && pixelAt(buf, nx, ny) !== null;
      });
      if (beside) edge.push([x, y]);
    }
  }
  for (const [x, y] of edge) setPixel(buf, x, y, K);
}

/** A straight run of pixels from the sprite's middle outward along a facing, for barrels. */
function ray(facing: number, from: number, to: number, originX = 0, originY = 0): [number, number][] {
  const a = (facing / FACINGS) * Math.PI * 2;
  const mid = UNIT_SPRITE_PX / 2;
  const out: [number, number][] = [];
  for (let r = from; r <= to; r += 0.5) {
    const x = Math.floor(mid + originX + Math.cos(a) * r);
    const y = Math.floor(mid + originY + Math.sin(a) * r);
    if (!out.some(([ox, oy]) => ox === x && oy === y)) out.push([x, y]);
  }
  return out;
}

function paintRaider(buf: PixelBuffer, colours: Ramp, facing: number, frame: number): void {
  paintParts(buf, raiderParts(colours, frame % WHEEL_FRAMES), facing);
  // The gun runs from its mount out over the bonnet; painted after the blocks so it stays one clean pixel wide.
  const a = (facing / FACINGS) * Math.PI * 2;
  const barrel = ray(facing, 1.2, 7, -Math.cos(a) * 2.8, -Math.sin(a) * 2.8);
  for (const [x, y] of barrel) setPixel(buf, x, y, ART.steelShine);
  outline(buf);
}

function paintHarvester(buf: PixelBuffer, colours: Ramp, facing: number, frame: number): void {
  paintParts(buf, harvesterParts(colours, frame % WHEEL_FRAMES, Math.floor(frame / WHEEL_FRAMES)), facing);
  outline(buf);
}

function paintTroopCarrier(buf: PixelBuffer, colours: Ramp, facing: number, frame: number): void {
  paintParts(buf, troopCarrierParts(colours, frame % WHEEL_FRAMES), facing);
  // A short barrel, hardly past the nose: a light gun, where the Raider's runs the length of its bonnet.
  const a = (facing / FACINGS) * Math.PI * 2;
  const barrel = ray(facing, 1.6, 4.4, Math.cos(a) * CUPOLA_AHEAD, Math.sin(a) * CUPOLA_AHEAD);
  for (const [x, y] of barrel) setPixel(buf, x, y, ART.steelShine);
  outline(buf);
}

/** The hull only: the turret is laid over it when it is drawn, as it turns by itself. */
function paintTank(buf: PixelBuffer, colours: Ramp, facing: number, frame: number): void {
  paintParts(buf, tankParts(colours, frame % WHEEL_FRAMES), facing);
  outline(buf);
}

/** Where a figure on foot stands in its sprite: its left column and the top row of its head. */
const FIGURE_LEFT = 8;
const FIGURE_TOP = 5;

/** The row under the headgear: the face shows only on the side the figure looks to; from behind it is all `back`. */
function paintFace(buf: PixelBuffer, dx: number, dy: number, back: string): void {
  for (const i of [-1, 0, 1]) {
    const shows = dy * 0.8 + i * dx > 0.25;
    setPixel(buf, FIGURE_LEFT + 1 + i, FIGURE_TOP + 2, shows ? (i < 0 ? skin.light : skin.dark) : back);
  }
}

/** Legs: seen from the side a stride opens and closes them; seen from front or back one leg leads. */
function paintLegs(buf: PixelBuffer, dx: number, frame: number): void {
  const left = FIGURE_LEFT;
  const legRow = FIGURE_TOP + 6;
  const sideways = Math.abs(dx) > 0.7;
  const legs: [number, number][] =
    frame === 0
      ? [[left, legRow], [left, legRow + 1], [left + 2, legRow], [left + 2, legRow + 1]]
      : sideways
        ? frame === 1
          ? [[left, legRow], [left - 1, legRow + 1], [left + 2, legRow], [left + 3, legRow + 1]]
          : [[left + 1, legRow], [left + 1, legRow + 1]]
        : frame === 1
          ? [[left, legRow], [left, legRow + 1], [left + 2, legRow]]
          : [[left, legRow], [left + 2, legRow], [left + 2, legRow + 1]];
  for (const [x, y] of legs) setPixel(buf, x, y, y === legRow ? C[4] : C[2]);
}

/** What tells one unarmed figure on foot from another. */
interface UnarmedLook {
  /** Paints the headgear's two rows. */
  readonly headgear: (buf: PixelBuffer, left: number, topRow: number) => void;
  /** The back of the head, shown on the sides the face is not. */
  readonly back: string;
  readonly clothes: Ramp;
  /** Rows of sleeve in the Player's colour, from the shoulder down. */
  readonly sleeveRows: number;
  /** What it carries, as two pixels: one near the body's middle and one at its edge. */
  readonly carried: { readonly near: string; readonly edge: string };
}

/** How far from the middle of the body the thing an unarmed figure carries reaches, in art pixels: to the body's edge, where a rifle would reach well past it. */
const CARRIED_REACH = 1.45;

/**
 * The figure the Medic and the Mechanic share: clothes over a belt in the
 * Player's colour, with a sleeve in that colour at each shoulder, since their
 * headgear is not in it as the Rifleman's is. It carries no weapon: something
 * small is held on the side it faces and stays close to the body.
 */
function paintUnarmed(buf: PixelBuffer, colours: Ramp, facing: number, frame: number, look: UnarmedLook): void {
  const a = (facing / FACINGS) * Math.PI * 2;
  const dx = Math.cos(a);
  const dy = Math.sin(a);
  const left = FIGURE_LEFT;
  const topRow = FIGURE_TOP;
  look.headgear(buf, left, topRow);
  paintFace(buf, dx, dy, look.back);
  for (let row = 0; row < 2; row++) {
    setPixel(buf, left, topRow + 3 + row, look.clothes.light);
    setPixel(buf, left + 1, topRow + 3 + row, look.clothes.mid);
    setPixel(buf, left + 2, topRow + 3 + row, look.clothes.dark);
  }
  setPixel(buf, left, topRow + 5, colours.mid);
  setPixel(buf, left + 1, topRow + 5, colours.mid);
  setPixel(buf, left + 2, topRow + 5, colours.dark);
  for (let row = 0; row < look.sleeveRows; row++) {
    setPixel(buf, left - 1, topRow + 3 + row, row === 0 ? colours.light : colours.mid);
    setPixel(buf, left + 3, topRow + 3 + row, colours.dark);
  }
  paintLegs(buf, dx, frame);
  // What it carries swings round the body with the facing. It is put on before the outline, so where it
  // passes the body's edge the outline closes round it and the figure stays one compact shape.
  const midX = left + 1.5;
  const midY = topRow + 4.5;
  const near = 0.4 * CARRIED_REACH;
  setPixel(buf, Math.floor(midX + dx * near), Math.floor(midY + dy * near), look.carried.near);
  setPixel(buf, Math.floor(midX + dx * CARRIED_REACH), Math.floor(midY + dy * CARRIED_REACH), look.carried.edge);
  outline(buf);
}

/**
 * Medic: a pale cap and coat with a green band and a green satchel, so it is
 * never taken for a Rifleman, whose headgear is his Player's colour over
 * khaki. The satchel hangs from a darker strap.
 */
const MEDIC_LOOK: UnarmedLook = {
  headgear: (buf, left, topRow) => {
    // The green band runs across the cap's middle.
    setPixel(buf, left, topRow, ward.light);
    setPixel(buf, left + 1, topRow, ward.light);
    setPixel(buf, left + 2, topRow, ward.mid);
    setPixel(buf, left, topRow + 1, ward.mid);
    setPixel(buf, left + 1, topRow + 1, aid.mark);
    setPixel(buf, left + 2, topRow + 1, ward.dark);
  },
  back: ward.dark,
  clothes: ward,
  sleeveRows: 2,
  carried: { near: aid.shade, edge: aid.mark },
};

/**
 * Mechanic: a yellow hard hat with a brim over oil-dark overalls, so it is
 * taken for neither the Rifleman (his Player's colour over khaki) nor the
 * Medic (pale, with green). It holds a short tool: a dark handle and a bright
 * steel head.
 */
const MECHANIC_LOOK: UnarmedLook = {
  headgear: (buf, left, topRow) => {
    // The brim is a pixel wider than the head on each side.
    setPixel(buf, left, topRow, hardHat.light);
    setPixel(buf, left + 1, topRow, hardHat.light);
    setPixel(buf, left + 2, topRow, hardHat.mid);
    setPixel(buf, left - 1, topRow + 1, hardHat.mid);
    setPixel(buf, left, topRow + 1, hardHat.mid);
    setPixel(buf, left + 1, topRow + 1, hardHat.mid);
    setPixel(buf, left + 2, topRow + 1, hardHat.dark);
    setPixel(buf, left + 3, topRow + 1, hardHat.dark);
  },
  back: hardHat.dark,
  clothes: overalls,
  // Down to work gloves, a row longer than the Medic's, so the owner still reads when soot or the tool hides a pixel or two.
  sleeveRows: 3,
  carried: { near: K, edge: ART.steelShine },
};

function paintMedic(buf: PixelBuffer, colours: Ramp, facing: number, frame: number): void {
  paintUnarmed(buf, colours, facing, frame, MEDIC_LOOK);
}

function paintMechanic(buf: PixelBuffer, colours: Ramp, facing: number, frame: number): void {
  paintUnarmed(buf, colours, facing, frame, MECHANIC_LOOK);
}

/**
 * Rifleman: a helmet in his Player's colour over a khaki jacket and dark legs.
 * He stands upright whichever way he faces; his face shows on the side he
 * looks to and his rifle points there.
 */
function paintRifleman(buf: PixelBuffer, colours: Ramp, facing: number, frame: number): void {
  const a = (facing / FACINGS) * Math.PI * 2;
  const dx = Math.cos(a);
  const dy = Math.sin(a);
  const left = FIGURE_LEFT;
  const topRow = FIGURE_TOP;
  // Helmet, two rows.
  setPixel(buf, left, topRow, colours.light);
  setPixel(buf, left + 1, topRow, colours.light);
  setPixel(buf, left + 2, topRow, colours.mid);
  setPixel(buf, left, topRow + 1, colours.mid);
  setPixel(buf, left + 1, topRow + 1, colours.mid);
  setPixel(buf, left + 2, topRow + 1, colours.dark);
  // From behind it is all helmet.
  paintFace(buf, dx, dy, colours.dark);
  // Jacket, three rows ending in a belt, with an arm at each shoulder.
  for (let row = 0; row < 3; row++) {
    setPixel(buf, left, topRow + 3 + row, row === 2 ? khaki.dark : khaki.light);
    setPixel(buf, left + 1, topRow + 3 + row, row === 2 ? khaki.dark : khaki.mid);
    setPixel(buf, left + 2, topRow + 3 + row, row === 2 ? K : khaki.dark);
  }
  for (const row of [0, 1]) {
    setPixel(buf, left - 1, topRow + 3 + row, row === 0 ? khaki.light : khaki.mid);
    setPixel(buf, left + 3, topRow + 3 + row, khaki.dark);
  }
  paintLegs(buf, dx, frame);
  // Looking away, the rifle is on the far side of him: only what sticks out past his body shows.
  const behind = dy < -0.3;
  const body: [number, number][] = [];
  for (let y = 0; y < buf.height; y++) for (let x = 0; x < buf.width; x++) if (pixelAt(buf, x, y) !== null) body.push([x, y]);
  outline(buf);
  // Held at the chest and levelled along the facing.
  const rifle = ray(facing, 0.5, 5, -0.5, -0.5);
  for (const [i, [x, y]] of rifle.entries()) {
    if (behind && body.some(([bx, by]) => bx === x && by === y)) continue;
    setPixel(buf, x, y, i === rifle.length - 1 ? C[5] : K);
  }
}

/** How far the launcher reaches ahead of the shoulder and behind it, in art pixels: well past a rifle's muzzle, and out behind the back, which no rifle is. */
const LAUNCHER_AHEAD = 4.5;
const LAUNCHER_BEHIND = 2.5;

/**
 * Rocket Gunner: a helmet in its Player's colour like the Rifleman's, since
 * both are fighters, but over a dark slate vest where he wears khaki, with
 * shoulder pads in its Player's colour. The launcher is what tells it at a
 * glance: a pale tube across the right shoulder, sticking out in front and
 * behind, with the warhead bright at its mouth.
 */
function paintRocketGunner(buf: PixelBuffer, colours: Ramp, facing: number, frame: number): void {
  const a = (facing / FACINGS) * Math.PI * 2;
  const dx = Math.cos(a);
  const dy = Math.sin(a);
  const left = FIGURE_LEFT;
  const topRow = FIGURE_TOP;
  // Helmet, two rows, with a dark band at its rim where the Rifleman's is plain.
  setPixel(buf, left, topRow, colours.light);
  setPixel(buf, left + 1, topRow, colours.mid);
  setPixel(buf, left + 2, topRow, colours.dark);
  for (const i of [0, 1, 2]) setPixel(buf, left + i, topRow + 1, C[1]);
  paintFace(buf, dx, dy, colours.dark);
  // Vest, three rows, with a pad at each shoulder.
  for (let row = 0; row < 3; row++) {
    setPixel(buf, left, topRow + 3 + row, flakVest.light);
    setPixel(buf, left + 1, topRow + 3 + row, flakVest.mid);
    setPixel(buf, left + 2, topRow + 3 + row, flakVest.dark);
  }
  for (const row of [0, 1]) {
    setPixel(buf, left - 1, topRow + 3 + row, row === 0 ? colours.light : colours.mid);
    setPixel(buf, left + 3, topRow + 3 + row, row === 0 ? colours.mid : colours.dark);
  }
  paintLegs(buf, dx, frame);
  // The tube lies on the right shoulder: level with the shoulders seen from the side, beside the head seen
  // from front or back, so the face and helmet always show. Put on before the outline, which closes round it
  // and makes it a pixel thicker to the eye than a rifle, which is drawn over the outline.
  const tube = ray(facing, -LAUNCHER_BEHIND, LAUNCHER_AHEAD, -0.5 - 2 * dy, -1.5);
  for (const [i, [x, y]] of tube.entries()) {
    setPixel(buf, x, y, i === tube.length - 1 ? launcher.nose : i < 3 ? launcher.shade : launcher.tube);
  }
  outline(buf);
}

/** Burns and soot on a damaged Unit: the same shape with some pixels blackened. */
function scorch(buf: PixelBuffer, salt: number, blotch: number): void {
  for (let y = 0; y < buf.height; y++) {
    for (let x = 0; x < buf.width; x++) {
      if (pixelAt(buf, x, y) === null) continue;
      // On a vehicle the blotches are two pixels across, so the damage reads as patches rather than noise.
      const h = hash2(Math.floor(x / blotch), Math.floor(y / blotch), salt);
      if (h < SCORCHED) setPixel(buf, x, y, ART.scorch);
      else if (h < SOOTED && pixelAt(buf, x, y) !== K) setPixel(buf, x, y, hash2(x, y, salt) < 0.5 ? smoke[1] : smoke[2]);
    }
  }
}

/** A soft shadow on the ground, a pixel down and to the right of the sprite. */
function castShadow(buf: PixelBuffer): void {
  const N = buf.width;
  const cast: [number, number][] = [];
  for (let y = 1; y < N; y++) {
    for (let x = 1; x < N; x++) {
      if (pixelAt(buf, x, y) === null && pixelAt(buf, x - 1, y - 1) !== null) cast.push([x, y]);
    }
  }
  for (const [x, y] of cast) setPixel(buf, x, y, ART.fog, SHADOW_ALPHA);
}

const SALT: Readonly<Record<UnitKind, number>> = { rifleman: 71, raider: 72, harvester: 73, medic: 74, troopCarrier: 75, mechanic: 76, tank: 77, rocketGunner: 78 };

const PAINTERS: Readonly<Record<UnitKind, (buf: PixelBuffer, colours: Ramp, facing: number, frame: number) => void>> = {
  rifleman: paintRifleman,
  medic: paintMedic,
  mechanic: paintMechanic,
  raider: paintRaider,
  harvester: paintHarvester,
  troopCarrier: paintTroopCarrier,
  tank: paintTank,
  rocketGunner: paintRocketGunner,
};

/** One frame of a Unit in its owner's colours, facing one of the 16 ways; `damaged` gives its look below half health. */
export function paintUnit(kind: UnitKind, owner: PlayerId, facing: number, frame: number, damaged: boolean): PixelBuffer {
  const buf = createPixelBuffer(UNIT_SPRITE_PX, UNIT_SPRITE_PX);
  const ramp = ART.player[owner];
  const f = ((frame % UNIT_FRAMES[kind]) + UNIT_FRAMES[kind]) % UNIT_FRAMES[kind];
  const way = ((facing % FACINGS) + FACINGS) % FACINGS;
  PAINTERS[kind](buf, ramp, way, f);
  // A figure on foot is too small for patches: its burns are single pixels.
  if (damaged) scorch(buf, SALT[kind], isInfantry(kind) ? 1 : 2);
  castShadow(buf);
  return buf;
}
