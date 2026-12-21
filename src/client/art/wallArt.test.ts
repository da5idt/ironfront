import { describe, expect, it } from "vitest";
import { PLAYER_IDS } from "../../sim";
import { ART } from "./artPalette";
import { isJoined, paintWallPiece, WALL_PIECES } from "./buildingArt";
import type { PixelBuffer } from "./pixelBuffer";
import { pixelAt } from "./pixelBuffer";
import { buildingSprite, damageSprite } from "./spriteSheet";
import { JOIN, joinsOf } from "./wallJoins";

const SIDES = [JOIN.north, JOIN.east, JOIN.south, JOIN.west];
/** The middle two pixels of each side's edge of a 12 pixel Cell. */
const EDGE: Record<number, readonly (readonly [number, number])[]> = {
  [JOIN.north]: [[5, 0], [6, 0]],
  [JOIN.east]: [[11, 5], [11, 6]],
  [JOIN.south]: [[5, 11], [6, 11]],
  [JOIN.west]: [[0, 5], [0, 6]],
};

function playerPixels(buf: PixelBuffer, owner: 0 | 1): number {
  const colours: string[] = Object.values(ART.player[owner]);
  let n = 0;
  for (let y = 0; y < buf.height; y++) for (let x = 0; x < buf.width; x++) if (colours.includes(pixelAt(buf, x, y) ?? "")) n++;
  return n;
}

describe("Wall pieces", () => {
  it("are one for each set of sides a Wall can join, all one Cell in size and all different, in both colours", () => {
    expect(WALL_PIECES).toBe(16);
    for (const owner of PLAYER_IDS) {
      const pieces = buildingSprite("wall", owner).pieces!;
      expect(pieces).toHaveLength(16);
      for (const p of pieces) {
        expect([p.frame.width, p.frame.height, p.shadow.width, p.shadow.height]).toEqual([12, 12, 12, 12]);
      }
      expect(new Set(pieces.map((p) => p.frame.data.join())).size, `Player ${owner}`).toBe(16);
    }
  });

  it("reach the Cell's edge on exactly the sides they join", () => {
    for (const owner of PLAYER_IDS) {
      for (let joins = 0; joins < 16; joins++) {
        const piece = paintWallPiece(owner, joins);
        for (const side of SIDES) {
          for (const [x, y] of EDGE[side]!) {
            expect(pixelAt(piece, x, y) !== null, `Player ${owner} piece ${joins} side ${side}`).toBe(isJoined(joins, side));
          }
        }
      }
    }
  });

  it("carry the owner's colour, and differ between the Players in nothing else", () => {
    for (let joins = 0; joins < 16; joins++) {
      const [a, b] = [paintWallPiece(0, joins), paintWallPiece(1, joins)];
      expect(playerPixels(a, 0), `piece ${joins}`).toBeGreaterThanOrEqual(4);
      for (let y = 0; y < 12; y++) {
        for (let x = 0; x < 12; x++) {
          const [pa, pb] = [pixelAt(a, x, y), pixelAt(b, x, y)];
          const step = (["dark", "mid", "light"] as const).find((s) => ART.player[0][s] === pa);
          expect(pb, `piece ${joins} at ${x},${y}`).toBe(step ? ART.player[1][step] : pa);
        }
      }
    }
  });

  it("the piece that joins nothing is the Wall's still picture, as its button shows it", () => {
    const sprite = buildingSprite("wall", 0);
    expect(sprite.frames[0]!.data.join()).toBe(sprite.pieces![0]!.frame.data.join());
    expect(buildingSprite("hq", 0).pieces).toBeNull();
  });

  it("has a damaged look with no fire: cracks that land on every piece's own pixels", () => {
    const { frames, rise } = damageSprite("wall");
    const f = frames[0]!;
    expect(f.height).toBe(12 + rise);
    let marks = 0;
    for (let y = 0; y < f.height; y++) {
      for (let x = 0; x < f.width; x++) {
        const p = pixelAt(f, x, y);
        if (p === null) continue;
        marks++;
        expect(ART.fire, `at ${x},${y}`).not.toContain(p);
        // Inside the Cell, and on wall in the piece that joins nothing, which every other piece covers too.
        expect(pixelAt(paintWallPiece(0, 0), x, y - rise), `at ${x},${y}`).not.toBeNull();
      }
    }
    expect(marks).toBeGreaterThanOrEqual(6);
  });
});

describe("which sides a Wall joins", () => {
  const wall = (id: number, x: number, y: number, owner: 0 | 1 = 0) => ({ id, kind: "wall" as const, owner, x, y });

  it("are the sides on which a Wall of the same Player stands in the Cell touching it", () => {
    // A row of three, with one more under the middle one.
    const joins = joinsOf([wall(1, 5, 5), wall(2, 6, 5), wall(3, 7, 5), wall(4, 6, 6)]);
    expect(joins.get(1)).toBe(JOIN.east);
    expect(joins.get(2)).toBe(JOIN.east | JOIN.west | JOIN.south);
    expect(joins.get(3)).toBe(JOIN.west);
    expect(joins.get(4)).toBe(JOIN.north);
  });

  it("do not count a Wall cornerwise, the other Player's Wall, or any other Building", () => {
    const joins = joinsOf([
      wall(1, 5, 5),
      wall(2, 6, 6),
      wall(3, 4, 5, 1),
      { id: 4, kind: "turret", owner: 0, x: 5, y: 4 },
    ]);
    expect(joins.get(1)).toBe(0);
    expect(joins.get(2)).toBe(0);
    expect(joins.get(3)).toBe(0);
    expect(joins.has(4)).toBe(false);
  });

  it("go by what the view lists, so a Fogged Wall joins as it was last seen", () => {
    // A remembered Wall is in the view's Buildings like any other, with the place it was seen at.
    const remembered = { ...wall(2, 6, 5, 1), remembered: true };
    const joins = joinsOf([wall(1, 5, 5, 1), remembered]);
    expect(joins.get(1)).toBe(JOIN.east);
    expect(joins.get(2)).toBe(JOIN.west);
  });
});
