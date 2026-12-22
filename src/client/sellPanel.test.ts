import { describe, expect, it } from "vitest";
import { type BuildingView, SELL, type TrainingView, TRAINS } from "../sim";
import { buildButtons } from "./buildPanel";
import { computeLayout, TRAIN_MENU_SLOTS } from "./layout";
import { KEY_HELP } from "./help";
import { SELL_HINTS, sellButton, sellKeyCommand, sellTarget, type SellView } from "./sellPanel";
import { trainButtons } from "./trainPanel";

const AREA = { x: 0, y: 230, width: 220, height: 500 };

/**
 * A Building as a Player's view lists it (BuildingView in src/sim/view.ts): `training` is set for the Player's
 * own Buildings that train and null for every other; only the other Player's can be `remembered`.
 */
function building(id: number, kind: BuildingView["kind"], more: Partial<BuildingView> = {}): BuildingView {
  const idle: TrainingView = { queue: [], progress: 0, rallyPoint: null };
  const training = TRAINS[kind] && (more.owner ?? 0) === 0 ? idle : null;
  return { id, kind, owner: 0, x: 3, y: 4, width: 2, height: 2, hp: 600, maxHp: 600, remembered: false, training, ...more };
}

const VIEW: SellView = {
  playerId: 0,
  buildings: [
    building(1, "hq"),
    building(2, "barracks"),
    building(3, "turret"),
    building(4, "vehicleFactory"),
    building(5, "barracks", { owner: 1 }),
    building(6, "refinery", { owner: 1, remembered: true }),
  ],
};

describe("which Building Sell would sell", () => {
  it("is the selected Building when it is the Player's own and no Unit is selected", () => {
    expect(sellTarget(VIEW, 0, 2)?.id).toBe(2);
    expect(sellTarget(VIEW, 0, 3)?.id).toBe(3);
  });

  it("is none for the HQ, which cannot be sold", () => {
    expect(sellTarget(VIEW, 0, 1)).toBeNull();
  });

  it("is none with no Building selected, with Units selected, or for a Building that is gone", () => {
    expect(sellTarget(VIEW, 0, null)).toBeNull();
    expect(sellTarget(VIEW, 3, null)).toBeNull();
    expect(sellTarget(VIEW, 1, 2)).toBeNull();
    expect(sellTarget(VIEW, 0, 99)).toBeNull();
  });

  it("is none for the other Player's Building, seen or remembered", () => {
    expect(sellTarget(VIEW, 0, 5)).toBeNull();
    expect(sellTarget(VIEW, 0, 6)).toBeNull();
  });
});

describe("Delete and Backspace", () => {
  it("sell the selected Building when exactly one own Building is selected", () => {
    expect(sellKeyCommand(VIEW, 0, 2)).toEqual({ type: "sell", buildingId: 2 });
    expect(sellKeyCommand(VIEW, 0, 3)).toEqual({ type: "sell", buildingId: 3 });
  });

  it("do nothing with no Building selected, with Units selected, or with the HQ selected", () => {
    expect(sellKeyCommand(VIEW, 0, null)).toBeNull();
    expect(sellKeyCommand(VIEW, 4, null)).toBeNull();
    expect(sellKeyCommand(VIEW, 2, 2)).toBeNull();
    expect(sellKeyCommand(VIEW, 0, 1)).toBeNull();
  });
});

describe("the Sell button", () => {
  it("sits under the selected Building's train buttons, the size of one of them", () => {
    const train = trainButtons(AREA, "vehicleFactory").map((b) => b.rect);
    const sell = sellButton(AREA, "vehicleFactory");
    const last = train.at(-1)!;
    expect(sell.y).toBeGreaterThanOrEqual(last.y + last.height);
    expect([sell.x, sell.width, sell.height]).toEqual([last.x, last.width, last.height]);
  });

  it("is alone at the top of the menu for a Building that trains nothing", () => {
    const top = trainButtons(AREA, "barracks")[0]!.rect;
    expect(sellButton(AREA, "turret")).toEqual(top);
    expect(sellButton(AREA, "refinery")).toEqual(top);
    // Where the build menu's top button starts, under a heading as tall as the tab row.
    expect(top.y).toBe(buildButtons(AREA, "base")[0]!.rect.y);
  });

  it("has a place of its own in every menu: the layout counts it with the longest train menu", () => {
    for (const kinds of Object.values(TRAINS)) expect(TRAIN_MENU_SLOTS).toBeGreaterThanOrEqual(kinds.length + 1);
  });

  it("ends above the sound strip under every train menu, on every window the game is laid out for", () => {
    for (const height of [1080, 800, 720, 657, 600]) {
      const l = computeLayout({ width: 1366, height });
      for (const kind of ["barracks", "vehicleFactory", "hospital", "turret"] as const) {
        const sell = sellButton(l.buttons, kind);
        expect(sell.height, `${kind} at ${height}`).toBeGreaterThan(0);
        expect(sell.y + sell.height, `${kind} at ${height}`).toBeLessThanOrEqual(l.soundStrip.y);
      }
    }
  });
});

describe("what Sell is said to give back", () => {
  it("is half the cost on the Sell button and on the Help screen, and a half is the share in the tuning file", () => {
    // The words are written out, so they are held to the number here: change one and this says to change the other.
    expect(SELL.refundShare).toBe(0.5);
    expect(SELL_HINTS.join(" ")).toMatch(/\bhalf its cost\b/i);
    const help = KEY_HELP.find((line) => line.codes.includes("Delete"))!;
    expect(help.does).toMatch(/\bhalf its cost\b/i);
  });
});
