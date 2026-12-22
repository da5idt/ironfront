import { anchorsPlacement, BUILDING_STATS, laidInLines, placementGap } from "./tuning";
import type { BuildingKind, CellPos, Terrain } from "./types";
import { cellIndexIn, isPassableTerrain } from "./types";
import type { PlayerView } from "./view";

// Where a Player may place a Building. One rule, decided from that Player's
// view and nothing else (Fog of War): the place Command, the client preview
// and the Computer Opponent all ask it of a PlayerView, so the Command's
// answer is the one the Player could have worked out. What the view cannot
// show is met only when the Building would appear (building.ts).

interface Footprint {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** What the placement rule needs to know about the ground. */
interface PlacementGround {
  readonly width: number;
  readonly height: number;
  /** Indexed by y * width + x. */
  readonly terrain: readonly Terrain[];
  /** False for Cells this Player has never seen. */
  explored(x: number, y: number): boolean;
  /** True where a Building or Unit is in the way. */
  occupied(x: number, y: number): boolean;
  /** The placing Player's own Buildings, of every kind: the rule leaves out those a gap is not counted from. */
  readonly ownBuildings: readonly (Footprint & { readonly kind: BuildingKind })[];
}

/** Why a Building cannot go there, or null when it can. */
function placementProblem(ground: PlacementGround, kind: BuildingKind, at: CellPos): string | null {
  const { width, height } = BUILDING_STATS[kind];
  const spot = { x: at.x, y: at.y, width, height };
  for (let y = at.y; y < at.y + height; y++) {
    for (let x = at.x; x < at.x + width; x++) {
      if (x < 0 || y < 0 || x >= ground.width || y >= ground.height) return "off the Map";
      if (!isPassableTerrain(ground.terrain[cellIndexIn(ground, x, y)]!)) return "impassable ground";
      if (!ground.explored(x, y)) return "Unexplored ground";
      if (ground.occupied(x, y)) return "something is in the way";
    }
  }
  const most = placementGap(kind);
  if (!ground.ownBuildings.some((b) => anchorsPlacement(b.kind) && gap(b, spot) <= most)) return "too far from own Buildings";
  return null;
}

/** Cells strictly between two footprints, along whichever axis they are furthest apart. */
function gap(a: Footprint, b: Footprint): number {
  const dx = Math.max(0, b.x - (a.x + a.width), a.x - (b.x + b.width));
  const dy = Math.max(0, b.y - (a.y + a.height), a.y - (b.y + b.height));
  return Math.max(dx, dy);
}

function covers(f: Footprint, x: number, y: number): boolean {
  return x >= f.x && y >= f.y && x < f.x + f.width && y < f.y + f.height;
}

/** The Match as the placement rule sees it from a Player's view: only what that Player knows. Remembered enemy Buildings count as in the way. */
function viewGround(view: PlayerView): PlacementGround {
  const { map } = view;
  return {
    width: map.width,
    height: map.height,
    terrain: map.terrain,
    explored: (x, y) => map.visibility[cellIndexIn(map, x, y)] !== "unexplored",
    occupied: (x, y) =>
      view.buildings.some((b) => covers(b, x, y)) ||
      view.units.some((u) => Math.floor(u.x) === x && Math.floor(u.y) === y),
    ownBuildings: view.buildings.filter((b) => b.owner === view.playerId),
  };
}

/**
 * Whether the Player whose view this is may place `kind` with its top-left
 * Cell at `at`, judged only from what that Player knows. Remembered enemy
 * Buildings count as in the way, standing or not. The place Command accepts
 * exactly these spots.
 */
export function canPlaceBuilding(view: PlayerView, kind: BuildingKind, at: CellPos): boolean {
  return placementProblemIn(view, kind, at) === null;
}

/** Why the Player whose view this is cannot place `kind` there, or null when it can. */
export function placementProblemIn(view: PlayerView, kind: BuildingKind, at: CellPos): string | null {
  return placementProblem(viewGround(view), kind, at);
}

// Laying a line (the Wall). The place Command, the client's preview and the
// Computer Opponent all run the one rule on a PlayerView, so what is shown is
// what the Command plans and charges.

/** What becomes of one Cell of a line: a piece is placed there, or the line has stopped by then and why. */
export type LineCellState = "placed" | "blocked" | "unaffordable";

export interface LineCell extends CellPos {
  readonly state: LineCellState;
}

export interface LinePlan {
  /**
   * Every Cell from the start to the end, in order. The line stops at the first Cell that cannot take a piece or
   * cannot be paid for; that Cell and every one after it carry why it stopped, whatever they hold themselves.
   */
  readonly cells: readonly LineCell[];
  /** How many pieces are placed: the Cells before the stop. */
  readonly placed: number;
  /** Credits charged at placement: every piece but the first, which the HQ built and was paid for then. */
  readonly cost: number;
}

/**
 * The Cells from `from` to `to` along one row or column. An end Cell off the
 * start's row and column is brought onto the longer of the two; when it is as
 * far along as down, onto the row. Never more than `most` Cells: a Command
 * may name any end Cell at all, and no line is longer than the Map it is on.
 */
export function lineCells(from: CellPos, to: CellPos, most: number): CellPos[] {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const alongRow = Math.abs(dx) >= Math.abs(dy);
  const length = Math.min(Math.abs(alongRow ? dx : dy), most - 1);
  const step = Math.sign(alongRow ? dx : dy);
  const cells: CellPos[] = [];
  for (let i = 0; i <= length; i++) {
    cells.push(alongRow ? { x: from.x + i * step, y: from.y } : { x: from.x, y: from.y + i * step });
  }
  return cells;
}

/**
 * What a line of `kind` from `from` to `to` comes to on that ground for a
 * Player holding `credits`. A kind not laid in lines has a line of one Cell.
 */
function linePlan(ground: PlacementGround, kind: BuildingKind, from: CellPos, to: CellPos, credits: number): LinePlan {
  const each = BUILDING_STATS[kind].cost;
  let stopped: LineCellState | null = null;
  let placed = 0;
  const cells = lineCells(from, laidInLines(kind) ? to : from, Math.max(ground.width, ground.height)).map((cell): LineCell => {
    if (!stopped) {
      if (placementProblem(ground, kind, cell) !== null) stopped = "blocked";
      else if (placed > 0 && placed * each > credits) stopped = "unaffordable";
      else placed++;
    }
    return { ...cell, state: stopped ?? "placed" };
  });
  return { cells, placed, cost: Math.max(0, placed - 1) * each };
}

/**
 * The line as the Player whose view this is can know it: its own Credits and
 * only what it sees or remembers. The place Command lays and charges this
 * plan; a Wall of it that meets a Building this Player has not seen is a
 * blocked placement, and the Walls after it are placed all the same.
 */
export function planBuildingLine(view: PlayerView, kind: BuildingKind, from: CellPos, to: CellPos): LinePlan {
  return linePlan(viewGround(view), kind, from, to, view.credits);
}
