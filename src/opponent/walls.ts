import {
  type BuildingView,
  buildingTraits,
  cellIndexIn,
  type CellPos,
  findPath,
  isPassableTerrain,
  OPPONENT,
  type PlayerView,
  type Vec,
} from "../sim";

// The other Player's Walls, as the Computer Opponent treats them: never what
// a wave is sent at, only something that can stand in its way. All of it is
// worked out from the Opponent's own Player view, so a Wall it has not seen
// is no Wall to it.

/** The other Player's Buildings the Player knows of that count toward Victory: what a wave is sent at. */
export function enemyTargets(view: PlayerView): BuildingView[] {
  return view.buildings.filter((b) => b.owner !== view.playerId && buildingTraits(b.kind).countsForVictory);
}

/** True for a Building that Units shoot at by themselves, which a Wall is not. */
export function drawsFire(b: BuildingView): boolean {
  return buildingTraits(b.kind).drawsFire;
}

/** The other Player's Building with that id the Player knows of, if it is one Units never fire at by themselves: it stands in a wave's way until an attack Command is given on it. */
export function enemyWall(view: PlayerView, id: number | null): BuildingView | null {
  if (id === null) return null;
  const b = view.buildings.find((o) => o.id === id);
  return b && b.owner !== view.playerId && !drawsFire(b) ? b : null;
}

/** How far the Player trusts a way: over every Cell it has explored, or only over those it sees now. */
export type WayTrusted = "remembered" | "inSight";

/**
 * What a Unit that ended short of its goal does next: break a Wall the Player
 * knows of, or go to a Cell and see what stands there.
 */
export type InTheWay = { readonly wall: BuildingView } | { readonly lookAt: CellPos };

/**
 * What is in the way of a Unit whose Attack-move ended short of `goal`: null
 * while the Player has seen a way there, and otherwise the first of the other
 * Player's Walls on the shortest route from where the Unit stands.
 *
 * A way counts only over Cells the Player has explored: the Simulation moves
 * a Unit by any way there is, seen or not, so a Unit that stopped short with
 * no way in what its Player has seen is one with no way at all. The route the
 * Wall is picked from may cross Unexplored ground, where nothing is known to stand.
 *
 * With `trusted` "inSight", a way counts only over Cells the Player sees now.
 * That is for a Unit that keeps ending short though a way is remembered: a
 * Wall built since on a Cell last seen empty is unknown until it is seen
 * again, so the Unit standing there is the sign that the remembered way is closed.
 *
 * Such a Unit may know no Wall on its route at all: where the ring is thick,
 * a route round over ground out of sight counts as shorter than one through
 * the Walls it knows, and a Wall out of sight is no Wall to the Player. Then
 * the answer is the first Cell of that route the Player does not see now and
 * that is not in `looked`, the Cells it has gone to see already. Null when
 * there is none: nothing is left to learn by walking.
 */
export function inTheWay(
  view: PlayerView,
  from: Vec,
  goal: BuildingView,
  trusted: WayTrusted,
  looked: ReadonlySet<number>,
): InTheWay | null {
  const walls = view.buildings.filter((b) => b.owner !== view.playerId && !drawsFire(b));
  // With no Wall known and the way remembered still trusted, there is nothing to work out.
  if (walls.length === 0 && trusted === "remembered") return null;
  const { width, height, terrain, visibility } = view.map;
  const index = (x: number, y: number): number => cellIndexIn(view.map, x, y);
  /** What stands on each Cell: nothing, the goal, a Wall of the other Player, or any other Building. */
  const on = new Map<number, BuildingView>();
  for (const b of view.buildings) {
    for (let y = b.y; y < b.y + b.height; y++) for (let x = b.x; x < b.x + b.width; x++) on.set(index(x, y), b);
  }
  const start: CellPos = { x: Math.floor(from.x), y: Math.floor(from.y) };
  // A route to a Cell of the goal's own footprint ends beside it, whichever side is open.
  const end: CellPos = { x: goal.x, y: goal.y };
  const ground = (x: number, y: number): boolean => isPassableTerrain(terrain[index(x, y)]!);
  const arrives = (path: readonly CellPos[] | null): boolean => {
    const last = path?.at(-1);
    return last !== undefined && on.get(index(last.x, last.y)) === goal;
  };
  const seen = (x: number, y: number): boolean => {
    const v = visibility[index(x, y)];
    return trusted === "inSight" ? v === "visible" : v !== "unexplored";
  };

  const seenWay = findPath(
    {
      width,
      height,
      walkable: (x, y) => {
        const b = on.get(index(x, y));
        return ground(x, y) && (b === undefined || b === goal) && seen(x, y);
      },
      cost: () => 1,
    },
    start,
    end,
  );
  if (arrives(seenWay)) return null;

  const isWall = (b: BuildingView | undefined): boolean => b !== undefined && walls.includes(b);
  const through = findPath(
    {
      width,
      height,
      walkable: (x, y) => {
        const b = on.get(index(x, y));
        return ground(x, y) && (b === undefined || b === goal || isWall(b));
      },
      cost: (x, y) => (isWall(on.get(index(x, y))) ? OPPONENT.wallSteps : 1),
    },
    start,
    end,
  );
  if (!through || !arrives(through)) return null;
  let before = start;
  for (const c of through) {
    const b = on.get(index(c.x, c.y));
    if (isWall(b)) return { wall: b! };
    // The search above steps slantwise between two Walls as if both were open. The Simulation lets no Unit
    // cut a corner so: with neither Cell beside the step open, one of the two Walls is in the way as well.
    const corners = [on.get(index(c.x, before.y)), on.get(index(before.x, c.y))];
    const corner = corners.find(isWall);
    if (c.x !== before.x && c.y !== before.y && corner && corners.every((o) => o !== undefined)) return { wall: corner };
    before = c;
  }
  if (trusted === "remembered") return null;
  const lookAt = through.find((c) => {
    const i = index(c.x, c.y);
    return visibility[i] !== "visible" && !looked.has(i);
  });
  return lookAt ? { lookAt } : null;
}
