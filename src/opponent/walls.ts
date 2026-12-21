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

/** The other Player's Building with that id the Player knows of, if it is one a wave is never sent at. */
export function enemyWall(view: PlayerView, id: number | null): BuildingView | null {
  if (id === null) return null;
  const b = view.buildings.find((o) => o.id === id);
  return b && b.owner !== view.playerId && !buildingTraits(b.kind).countsForVictory ? b : null;
}

/**
 * The Wall to break for a Unit whose Attack-move ended short of `goal`: null
 * while the Player has seen a way there, and otherwise the first of the other
 * Player's Walls on the shortest route from where the Unit stands (null again
 * when no Wall it knows of is on that route).
 *
 * A way counts only over Cells the Player has explored: the Simulation moves
 * a Unit by any way there is, seen or not, so a Unit that stopped short with
 * no way in what its Player has seen is one with no way at all. The route the
 * Wall is picked from may cross Unexplored ground, where nothing is known to stand.
 *
 * With `doubted`, a way counts only over Cells the Player sees now. That is
 * for a Unit that keeps ending short though a way is remembered: a Wall built
 * since on a Cell last seen empty is unknown until it is seen again, so the
 * Unit standing there is the sign that the remembered way is closed.
 */
export function wallInTheWay(view: PlayerView, from: Vec, goal: BuildingView, doubted = false): BuildingView | null {
  const walls = view.buildings.filter((b) => b.owner !== view.playerId && !buildingTraits(b.kind).countsForVictory);
  if (walls.length === 0) return null;
  const { width, height, terrain, visibility } = view.map;
  /** What stands on each Cell: nothing, the goal, a Wall of the other Player, or any other Building. */
  const on = new Map<number, BuildingView>();
  for (const b of view.buildings) {
    for (let y = b.y; y < b.y + b.height; y++) for (let x = b.x; x < b.x + b.width; x++) on.set(y * width + x, b);
  }
  const start: CellPos = { x: Math.floor(from.x), y: Math.floor(from.y) };
  // A route to a Cell of the goal's own footprint ends beside it, whichever side is open.
  const end: CellPos = { x: goal.x, y: goal.y };
  const ground = (x: number, y: number): boolean => isPassableTerrain(terrain[cellIndexIn(view.map, x, y)]!);
  const arrives = (path: readonly CellPos[] | null): boolean => on.get(cellOf(path?.at(-1), width)) === goal;
  const seen = (x: number, y: number): boolean => {
    const v = visibility[y * width + x];
    return doubted ? v === "visible" : v !== "unexplored";
  };

  const seenWay = findPath(
    {
      width,
      height,
      walkable: (x, y) => {
        const b = on.get(y * width + x);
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
        const b = on.get(y * width + x);
        return ground(x, y) && (b === undefined || b === goal || isWall(b));
      },
      cost: (x, y) => (isWall(on.get(y * width + x)) ? OPPONENT.wallSteps : 1),
    },
    start,
    end,
  );
  if (!through || !arrives(through)) return null;
  for (const c of through) {
    const b = on.get(c.y * width + c.x);
    if (isWall(b)) return b!;
  }
  return null;
}

function cellOf(c: CellPos | undefined, width: number): number {
  return c ? c.y * width + c.x : -1;
}
