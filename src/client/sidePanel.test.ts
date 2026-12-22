import { describe, expect, it } from "vitest";
import { BUILDING_STATS, type BuildingView, type ProductionView, TRAINING, type TrainingView, TRAINS, UNIT_STATS } from "../sim";
import { creditsShortPress, showsBuildMenu, type SidePanelView, sidePanelPress, tabPress } from "./sidePanel";
import { buildButtons, buildTabRects } from "./buildPanel";
import type { BuildTabId } from "./buildTabs";
import { keyAction } from "./keys";
import { sellButton } from "./sellPanel";
import { trainButtons } from "./trainPanel";

const AREA = { x: 0, y: 230, width: 220, height: 500 };

/**
 * A Building as a Player's view lists its own (BuildingView in src/sim/view.ts): `training` is the queue of
 * a Barracks or Vehicle Factory and null for every other Building; an own Building is never `remembered`.
 * Place, size and health are not read by the side panel.
 */
function building(id: number, kind: BuildingView["kind"], training: TrainingView | null): BuildingView {
  return { id, kind, owner: 0, x: 3, y: 4, width: 2, height: 2, hp: 600, maxHp: 600, remembered: false, training };
}

/** A trainer with nothing queued, as trainingView (src/sim/training.ts) gives it. */
const idle: TrainingView = { queue: [], progress: 0, rallyPoint: null };
const BUILDINGS = [
  building(1, "hq", null),
  building(2, "barracks", idle),
  building(3, "vehicleFactory", idle),
  building(4, "hospital", idle),
  building(5, "turret", null),
];

function panelView(credits: number, production: ProductionView | null = null): SidePanelView {
  // Nothing locked, as for a Player with every Building: lockedButtons.test.ts has the locked buttons.
  return { playerId: 0, credits, production, buildings: BUILDINGS, locked: { buildings: {}, units: {} } };
}

describe("pressing a side panel button by key", () => {
  /** What a left press of the button at `index` would start building with that tab on show. */
  const started = (tab: BuildTabId, index: number) => {
    const action = sidePanelPress(panelView(10_000), null, tab, AREA, { index }, "left");
    return action?.type === "command" && action.command.type === "startBuilding" ? action.command.kind : null;
  };

  it("on the Base tab starts Refinery, Power Plant, Barracks, Vehicle Factory and Hospital for Z to B, and nothing for N", () => {
    expect([0, 1, 2, 3, 4, 5].map((i) => started("base", i))).toEqual([
      "refinery",
      "powerPlant",
      "barracks",
      "vehicleFactory",
      "hospital",
      null,
    ]);
  });

  it("on the Defence tab the same keys start Turret and Wall, and the rest do nothing", () => {
    expect([0, 1, 2, 3, 4, 5].map((i) => started("defence", i))).toEqual(["turret", "wall", null, null, null, null]);
  });

  it("the second menu key (X) starts a Power Plant on the Base tab, and puts a finished one on the cursor", () => {
    const x = { code: "KeyX", ctrlKey: false, metaKey: false, altKey: false, shiftKey: false };
    expect(keyAction(x)).toEqual({ type: "menuButton", index: 1 });
    expect(sidePanelPress(panelView(10_000), null, "base", AREA, { index: 1 }, "left")).toEqual({
      type: "command",
      command: { type: "startBuilding", kind: "powerPlant" },
    });
    const ready = panelView(0, { kind: "powerPlant", progress: 1, ready: true });
    expect(sidePanelPress(ready, null, "base", AREA, { index: 1 }, "left")).toEqual({ type: "place", kind: "powerPlant" });
    // A click on the second button does the same as the key.
    const rect = buildButtons(AREA, "base")[1]!.rect;
    expect(sidePanelPress(panelView(10_000), null, "base", AREA, { point: { x: rect.x + 3, y: rect.y + 3 } }, "left")).toEqual({
      type: "command",
      command: { type: "startBuilding", kind: "powerPlant" },
    });
    expect(creditsShortPress(panelView(BUILDING_STATS.powerPlant.cost - 1), null, "base", AREA, { index: 1 }, "left")).toBe(true);
  });

  it("puts a ready Building on the cursor, like a left-click on its button", () => {
    const ready = panelView(0, { kind: "turret", progress: 1, ready: true });
    expect(sidePanelPress(ready, null, "defence", AREA, { index: 0 }, "left")).toEqual({ type: "place", kind: "turret" });
  });

  it("presses only the tab on show: a ready Building on the other tab is not placed by the key in its old place", () => {
    const ready = panelView(0, { kind: "turret", progress: 1, ready: true });
    // On Base the top button is the Refinery's, greyed while the HQ holds the Turret.
    expect(sidePanelPress(ready, null, "base", AREA, { index: 0 }, "left")).toBeNull();
    const turret = buildButtons(AREA, "defence")[0]!.rect;
    expect(sidePanelPress(ready, null, "base", AREA, { point: { x: turret.x + 3, y: turret.y + 3 } }, "left")).toBeNull();
    // A right-click there does not cancel it either: the button under the mouse is the Refinery's.
    expect(sidePanelPress(ready, null, "base", AREA, { point: { x: turret.x + 3, y: turret.y + 3 } }, "right")).toBeNull();
  });

  it("with a Barracks selected, trains a Rifleman on the first key and a Rocket Gunner on the second (X), and does nothing on the others", () => {
    const view = panelView(10_000);
    expect(sidePanelPress(view, 2, "base", AREA, { index: 0 }, "left")).toEqual({
      type: "command",
      command: { type: "train", buildingId: 2, kind: "rifleman" },
    });
    const x = { code: "KeyX", ctrlKey: false, metaKey: false, altKey: false, shiftKey: false };
    expect(keyAction(x)).toEqual({ type: "menuButton", index: 1 });
    const train = { type: "command", command: { type: "train", buildingId: 2, kind: "rocketGunner" } };
    expect(sidePanelPress(view, 2, "base", AREA, { index: 1 }, "left")).toEqual(train);
    // A click on its button does the same, and too few Credits greys it.
    const rect = trainButtons(AREA, "barracks")[1]!.rect;
    const point = { x: rect.x + 1, y: rect.y + 1 };
    expect(sidePanelPress(view, 2, "base", AREA, { point }, "left")).toEqual(train);
    expect(sidePanelPress(panelView(UNIT_STATS.rocketGunner.cost - 1), 2, "base", AREA, { point }, "left")).toBeNull();
    for (const index of [2, 3, 4]) expect(sidePanelPress(view, 2, "base", AREA, { index }, "left")).toBeNull();
  });

  it("with a Vehicle Factory selected, the third key (C) trains a Mechanic; a click on its button does too, a right-click cancels it, and too few Credits greys it", () => {
    const c = { code: "KeyC", ctrlKey: false, metaKey: false, altKey: false, shiftKey: false };
    expect(keyAction(c)).toEqual({ type: "menuButton", index: 2 });
    const train = { type: "command", command: { type: "train", buildingId: 3, kind: "mechanic" } };
    expect(sidePanelPress(panelView(10_000), 3, "base", AREA, { index: 2 }, "left")).toEqual(train);
    const rect = trainButtons(AREA, "vehicleFactory")[2]!.rect;
    const point = { x: rect.x + 1, y: rect.y + 1 };
    expect(sidePanelPress(panelView(UNIT_STATS.mechanic.cost), 3, "base", AREA, { point }, "left")).toEqual(train);
    expect(sidePanelPress(panelView(UNIT_STATS.mechanic.cost - 1), 3, "base", AREA, { point }, "left")).toBeNull();
    expect(creditsShortPress(panelView(UNIT_STATS.mechanic.cost - 1), 3, "base", AREA, { point }, "left")).toBe(true);
    const queued: TrainingView = { queue: ["raider", "mechanic"], progress: 0.5, rallyPoint: null };
    const view = { ...panelView(0), buildings: [building(3, "vehicleFactory", queued)] };
    expect(sidePanelPress(view, 3, "base", AREA, { point }, "right")).toEqual({
      type: "command",
      command: { type: "cancelTraining", buildingId: 3 },
    });
  });

  it("with a Vehicle Factory selected, trains a Raider on the first key, a Harvester on the second, a Troop Carrier on the fourth and a Tank on its last button, the fifth (B)", () => {
    const view = panelView(10_000);
    expect(sidePanelPress(view, 3, "base", AREA, { index: 0 }, "left")).toEqual({
      type: "command",
      command: { type: "train", buildingId: 3, kind: "raider" },
    });
    expect(sidePanelPress(view, 3, "base", AREA, { index: 1 }, "left")).toEqual({
      type: "command",
      command: { type: "train", buildingId: 3, kind: "harvester" },
    });
    expect(sidePanelPress(view, 3, "base", AREA, { index: 3 }, "left")).toEqual({
      type: "command",
      command: { type: "train", buildingId: 3, kind: "troopCarrier" },
    });
    const last = TRAINS.vehicleFactory!.length - 1;
    const b = { code: "KeyB", ctrlKey: false, metaKey: false, altKey: false, shiftKey: false };
    expect(keyAction(b)).toEqual({ type: "menuButton", index: last });
    expect(sidePanelPress(view, 3, "base", AREA, { index: last }, "left")).toEqual({
      type: "command",
      command: { type: "train", buildingId: 3, kind: "tank" },
    });
    // No button past the last: the next key does nothing.
    expect(sidePanelPress(view, 3, "base", AREA, { index: last + 1 }, "left")).toBeNull();
  });

  it("with a Hospital selected, trains a Medic on the first key (Z) and does nothing on the others", () => {
    const view = panelView(10_000);
    const z = { code: "KeyZ", ctrlKey: false, metaKey: false, altKey: false, shiftKey: false };
    expect(keyAction(z)).toEqual({ type: "menuButton", index: 0 });
    expect(sidePanelPress(view, 4, "base", AREA, { index: 0 }, "left")).toEqual({
      type: "command",
      command: { type: "train", buildingId: 4, kind: "medic" },
    });
    for (const index of [1, 2, 3, 4]) expect(sidePanelPress(view, 4, "base", AREA, { index }, "left")).toBeNull();
  });

  it("with a Hospital selected, a right-click on the Medic button cancels the newest Medic in the queue", () => {
    const queued: TrainingView = { queue: ["medic", "medic"], progress: 0.5, rallyPoint: null };
    const view = { ...panelView(0), buildings: [building(4, "hospital", queued)] };
    const rect = trainButtons(AREA, "hospital")[0]!.rect;
    expect(sidePanelPress(view, 4, "base", AREA, { point: { x: rect.x + 1, y: rect.y + 1 } }, "right")).toEqual({
      type: "command",
      command: { type: "cancelTraining", buildingId: 4 },
    });
    // No Credits for a third: a left press is the "Credits short" kind, as at the Barracks.
    expect(creditsShortPress(view, 4, "base", AREA, { index: 0 }, "left")).toBe(true);
  });

  it("does nothing on a greyed-out button", () => {
    expect(sidePanelPress(panelView(UNIT_STATS.rifleman.cost - 1), 2, "base", AREA, { index: 0 }, "left")).toBeNull();
    expect(sidePanelPress(panelView(0), null, "base", AREA, { index: 1 }, "left")).toBeNull();
  });
});

describe("clicking a side panel button", () => {
  it("does the same as its key", () => {
    const view = panelView(10_000);
    const middle = (r: { x: number; y: number; width: number; height: number }) => ({
      x: r.x + r.width / 2,
      y: r.y + r.height / 2,
    });
    const first = sidePanelPress(view, null, "base", AREA, { index: 0 }, "left");
    const firstBuild = buildButtons(AREA, "base")[0]!.rect;
    expect(sidePanelPress(view, null, "base", AREA, { point: middle(firstBuild) }, "left")).toEqual(first);
    const trained = sidePanelPress(view, 3, "base", AREA, { index: 1 }, "left");
    const secondTrain = trainButtons(AREA, "vehicleFactory")[1]!.rect;
    expect(sidePanelPress(view, 3, "base", AREA, { point: middle(secondTrain) }, "left")).toEqual(trained);
  });

  it("a key or a left-click on the Building in progress does nothing, while a right-click on it cancels", () => {
    const view = { ...panelView(10_000), production: { kind: "barracks" as const, progress: 0.5, ready: false } };
    expect(sidePanelPress(view, null, "base", AREA, { index: 2 }, "left")).toBeNull();
    const rect = buildButtons(AREA, "base")[2]!.rect;
    expect(sidePanelPress(view, null, "base", AREA, { point: { x: rect.x + 1, y: rect.y + 1 } }, "left")).toBeNull();
    expect(sidePanelPress(view, null, "base", AREA, { point: { x: rect.x + 1, y: rect.y + 1 } }, "right")).toEqual({
      type: "command",
      command: { type: "cancelBuilding" },
    });
  });

  it("does nothing between buttons", () => {
    expect(sidePanelPress(panelView(10_000), null, "base", AREA, { point: { x: 20, y: AREA.y + 5 } }, "left")).toBeNull();
  });
});

describe("a press refused for want of Credits", () => {
  const barracksKey = { index: 2 };
  const short = BUILDING_STATS.barracks.cost - 1;

  it("is a left press, by key or click, on a Building the Player cannot pay for", () => {
    expect(creditsShortPress(panelView(short), null, "base", AREA, barracksKey, "left")).toBe(true);
    const rect = buildButtons(AREA, "base")[2]!.rect;
    expect(creditsShortPress(panelView(short), null, "base", AREA, { point: { x: rect.x + 1, y: rect.y + 1 } }, "left")).toBe(true);
  });

  it("is a left press on a Unit the Player cannot pay for", () => {
    expect(creditsShortPress(panelView(UNIT_STATS.rifleman.cost - 1), 2, "base", AREA, { index: 0 }, "left")).toBe(true);
  });

  it("is not a press that goes through", () => {
    expect(creditsShortPress(panelView(BUILDING_STATS.barracks.cost), null, "base", AREA, barracksKey, "left")).toBe(false);
    expect(creditsShortPress(panelView(UNIT_STATS.rifleman.cost), 2, "base", AREA, { index: 0 }, "left")).toBe(false);
  });

  it("is not a press refused for another reason", () => {
    // The HQ is busy with something else: more Credits would not help.
    const busy = panelView(0, { kind: "turret", progress: 0.2, ready: false });
    expect(creditsShortPress(busy, null, "base", AREA, barracksKey, "left")).toBe(false);
    // The queue is full.
    const full: TrainingView = { queue: Array(TRAINING.queueSize).fill("rifleman"), progress: 0, rallyPoint: null };
    const view = { ...panelView(0), buildings: [building(2, "barracks", full)] };
    expect(creditsShortPress(view, 2, "base", AREA, { index: 0 }, "left")).toBe(false);
  });

  it("is not a right-click, which only ever cancels", () => {
    expect(creditsShortPress(panelView(short), null, "base", AREA, barracksKey, "right")).toBe(false);
  });

  it("is not a press where there is no button", () => {
    expect(creditsShortPress(panelView(0), null, "base", AREA, { point: { x: 20, y: AREA.y + 5 } }, "left")).toBe(false);
    expect(creditsShortPress(panelView(0), 2, "base", AREA, { index: 3 }, "left")).toBe(false);
  });
});

describe("the Sell button in the side panel", () => {
  const middle = (r: { x: number; y: number; width: number; height: number }) => ({
    point: { x: r.x + r.width / 2, y: r.y + r.height / 2 },
  });

  it("sells the selected Building on a left-click, whatever the Credits", () => {
    const sell = { type: "command", command: { type: "sell", buildingId: 3 } };
    expect(sidePanelPress(panelView(0), 3, "base", AREA, middle(sellButton(AREA, "vehicleFactory")), "left")).toEqual(sell);
  });

  it("does nothing on a right-click, and no menu key reaches it", () => {
    const at = middle(sellButton(AREA, "barracks"));
    expect(sidePanelPress(panelView(10_000), 2, "base", AREA, at, "right")).toBeNull();
    // The Barracks has two train buttons; the next place down is the Sell button's.
    expect(sidePanelPress(panelView(10_000), 2, "base", AREA, { index: 2 }, "left")).toBeNull();
    expect(creditsShortPress(panelView(0), 2, "base", AREA, at, "left")).toBe(false);
  });

  it("is the only button with a Building selected that trains nothing: the build menu is away", () => {
    const view = panelView(10_000);
    expect(sidePanelPress(view, 5, "base", AREA, middle(sellButton(AREA, "turret")), "left")).toEqual({
      type: "command",
      command: { type: "sell", buildingId: 5 },
    });
    for (const index of [0, 1, 2, 3, 4]) expect(sidePanelPress(view, 5, "base", AREA, { index }, "left")).toBeNull();
    const second = buildButtons(AREA, "base")[1]!.rect;
    expect(sidePanelPress(view, 5, "base", AREA, middle(second), "left")).toBeNull();
    expect(creditsShortPress(panelView(0), 5, "base", AREA, { index: 1 }, "left")).toBe(false);
  });

  it("is not there with the HQ selected, which shows the build menu as with nothing selected", () => {
    const view = panelView(10_000);
    expect(sidePanelPress(view, 1, "base", AREA, { index: 1 }, "left")).toEqual(sidePanelPress(view, null, "base", AREA, { index: 1 }, "left"));
    expect(sidePanelPress(view, 1, "base", AREA, middle(buildButtons(AREA, "base")[0]!.rect), "left")).toEqual({
      type: "command",
      command: { type: "startBuilding", kind: "refinery" },
    });
  });
});

describe("the tab row in the side panel", () => {
  const on = (id: BuildTabId) => {
    const rect = buildTabRects(AREA).find((tab) => tab.id === id)!.rect;
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  };

  it("a click on a tab names that tab, whichever is on show", () => {
    expect(tabPress(panelView(0), null, AREA, on("defence"))).toBe("defence");
    expect(tabPress(panelView(0), null, AREA, on("base"))).toBe("base");
  });

  it("is there with the HQ selected, which shows the build menu", () => {
    expect(showsBuildMenu(panelView(0), 1)).toBe(true);
    expect(tabPress(panelView(0), 1, AREA, on("defence"))).toBe("defence");
  });

  it("is away while a train menu or a lone Sell button shows: a click where it was names no tab", () => {
    for (const selected of [2, 3, 4, 5]) {
      expect(showsBuildMenu(panelView(0), selected), `Building ${selected}`).toBe(false);
      expect(tabPress(panelView(0), selected, AREA, on("defence")), `Building ${selected}`).toBeNull();
    }
    expect(showsBuildMenu(panelView(0), null)).toBe(true);
  });

  it("names no tab for a click on a button or off the row", () => {
    const button = buildButtons(AREA, "base")[0]!.rect;
    expect(tabPress(panelView(0), null, AREA, { x: button.x + 5, y: button.y + 5 })).toBeNull();
    expect(tabPress(panelView(0), null, AREA, { x: AREA.x + 1, y: AREA.y + 1 })).toBeNull();
  });

  it("a click on a tab presses no button", () => {
    expect(sidePanelPress(panelView(10_000), null, "base", AREA, { point: on("defence") }, "left")).toBeNull();
    expect(sidePanelPress(panelView(10_000), null, "base", AREA, { point: on("base") }, "right")).toBeNull();
  });
});
