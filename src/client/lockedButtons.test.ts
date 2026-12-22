import { describe, expect, it } from "vitest";
import {
  BUILDING_STATS,
  type BuildingKind,
  type BuildingView,
  createMatch,
  getPlayerView,
  HQ_BUILDS,
  issueCommand,
  type LockedView,
  needsParts,
  type ProductionView,
  type TrainingView,
  UNIT_STATS,
} from "../sim";
import { openMap } from "../sim/testing/maps";
import { addTestBuilding, setTestCredits } from "../sim/testing/setup";
import { BUILD_BUTTON_HEIGHT, buildButtons, buttonLook, buttonState, panelClick, type PanelView } from "./buildPanel";
import { tabKinds } from "./buildTabs";
import { reasonPlace } from "./buttonPainter";
import { computeLayout, LEAST_BUTTON_HEIGHT } from "./layout";
import { lockedLook, needsLines } from "./lockedLabel";
import { BUTTON_LOCKED } from "./palette";
import { creditsShortPress, lockedPress, type SidePanelView, sidePanelPress } from "./sidePanel";
import { trainButtons, trainButtonState, trainClick } from "./trainPanel";

// Locked build and train buttons, as pure functions of the Player view's
// locked list. The lists below are what the Simulation's view carries
// (LockedView in src/sim/prerequisites.ts): a kind is listed only while
// locked, with the own Buildings it still needs.

const AREA = { x: 0, y: 230, width: 220, height: 500 };
const PLENTY = 50_000;
/** A new Match: an HQ and a Refinery, so everything the table names is locked. */
const OPENING: LockedView = {
  buildings: { vehicleFactory: ["powerPlant"], turret: ["barracks"], hospital: ["barracks"] },
  units: { rocketGunner: ["vehicleFactory"] },
};
const NOTHING: LockedView = { buildings: {}, units: {} };

function view(locked: LockedView, credits = PLENTY, production: ProductionView | null = null): PanelView {
  return { credits, production, locked };
}

describe("what a locked button reads", () => {
  it("names the Building it needs", () => {
    expect(needsLines(["barracks"])).toEqual(["Needs a Barracks"]);
    expect(needsLines(["vehicleFactory"])).toEqual(["Needs a Vehicle Factory"]);
  });

  it("names both when two are missing, on a line each", () => {
    expect(needsLines(["refinery", "powerPlant"])).toEqual(["Needs a Refinery", "and a Power Plant"]);
  });

  it("says it in the words a rejected Command gives as its reason, so the button and the Simulation cannot drift apart", () => {
    for (const missing of [["barracks"], ["refinery", "powerPlant"]] as const) {
      expect(needsLines(missing).join(" ").toLowerCase()).toBe(needsParts(missing).join(" ").toLowerCase());
    }
    const match = createMatch(openMap(30, 30), 1);
    expect(issueCommand(match, 0, { type: "startBuilding", kind: "vehicleFactory" })).toEqual({
      ok: false,
      reason: needsParts(["powerPlant"]).join(" "),
    });
  });
});

describe("how a locked button is drawn, on either menu", () => {
  it("reads what it needs, and keeps the frame every button has until it is the one just pressed", () => {
    expect(lockedLook(["barracks"], false)).toEqual({ reason: ["Needs a Barracks"], edge: null });
    expect(lockedLook(["barracks"], true)).toEqual({ reason: ["Needs a Barracks"], edge: { colour: BUTTON_LOCKED, thick: 2 } });
  });
});

describe("where a locked button shows its reason", () => {
  it("is the hint lines on a button with room for one, and the cost's line on a shorter one: never nowhere", () => {
    expect(reasonPlace(BUILD_BUTTON_HEIGHT)).toBe("hints");
    expect(reasonPlace(52)).toBe("hints");
    expect(reasonPlace(51)).toBe("costLine");
    for (let height = LEAST_BUTTON_HEIGHT; height <= BUILD_BUTTON_HEIGHT; height++) {
      expect(reasonPlace(height), `a button ${height} high`).not.toBe("none");
    }
  });

  it("is shown on the build menu's buttons at the two window sizes the game is reviewed at", () => {
    for (const screen of [{ width: 1366, height: 657 }, { width: 1280, height: 800 }]) {
      const height = buildButtons(computeLayout(screen).buttons, "base")[0]!.rect.height;
      expect(reasonPlace(height), `${screen.width}x${screen.height}`).not.toBe("none");
    }
  });
});

describe("a locked build button", () => {
  it("is locked while its Building is in the view's locked list, whatever the Player's Credits", () => {
    for (const kind of HQ_BUILDS) {
      const listed = kind in OPENING.buildings;
      expect(buttonState(view(OPENING), kind), kind).toBe(listed ? "locked" : "available");
      expect(buttonState(view(NOTHING), kind), kind).toBe("available");
    }
    expect(buttonState(view(OPENING, 0), "turret")).toBe("locked");
  });

  it("says locked, not busy, while the HQ builds something else: the reason that lasts is the one shown", () => {
    const busy = view(OPENING, PLENTY, { kind: "barracks", progress: 0.2, ready: false });
    expect(buttonState(busy, "turret")).toBe("locked");
    expect(buttonState(busy, "refinery")).toBe("busy");
  });

  it("a click or a right-click on it does nothing", () => {
    expect(panelClick(view(OPENING), "turret", "left")).toBeNull();
    expect(panelClick(view(OPENING), "turret", "right")).toBeNull();
  });

  it("a Building under way when its prerequisite is lost still shows its progress, is placed and can be cancelled", () => {
    const building = view(OPENING, 0, { kind: "turret", progress: 0.4, ready: false });
    expect(buttonState(building, "turret")).toBe("building");
    expect(panelClick(building, "turret", "right")).toEqual({ type: "command", command: { type: "cancelBuilding" } });
    const ready = view(OPENING, 0, { kind: "turret", progress: 1, ready: true });
    expect(buttonState(ready, "turret")).toBe("ready");
    expect(buttonLook(ready, "turret", "turret")).toBe("placing");
    expect(panelClick(ready, "turret", "left")).toEqual({ type: "place", kind: "turret" });
  });
});

describe("a locked train button", () => {
  const idle: TrainingView = { queue: [], progress: 0, rallyPoint: null };

  it("is locked while its Unit is in the view's locked list, and available once it is not", () => {
    expect(trainButtonState(PLENTY, idle, "rocketGunner", OPENING.units).status).toBe("locked");
    expect(trainButtonState(PLENTY, idle, "rifleman", OPENING.units).status).toBe("available");
    expect(trainButtonState(PLENTY, idle, "rocketGunner", NOTHING.units).status).toBe("available");
    expect(trainButtonState(0, idle, "rocketGunner", OPENING.units).status).toBe("locked");
  });

  it("a click on it queues nothing", () => {
    expect(trainClick(7, idle, PLENTY, "rocketGunner", "left", OPENING.units)).toBeNull();
    expect(trainClick(7, idle, PLENTY, "rocketGunner", "left", NOTHING.units)).toEqual({
      type: "train",
      buildingId: 7,
      kind: "rocketGunner",
    });
  });

  it("still shows the ones queued before it locked, and a right-click still cancels the newest", () => {
    const queued: TrainingView = { queue: ["rocketGunner", "rocketGunner"], progress: 0.5, rallyPoint: null };
    expect(trainButtonState(PLENTY, queued, "rocketGunner", OPENING.units)).toEqual({ status: "locked", queued: 2, progress: 0.5 });
    expect(trainClick(7, queued, PLENTY, "rocketGunner", "right", OPENING.units)).toEqual({ type: "cancelTraining", buildingId: 7 });
  });
});

describe("pressing a locked side panel button", () => {
  const idle: TrainingView = { queue: [], progress: 0, rallyPoint: null };
  /** An own Building as a Player's view lists it (BuildingView in src/sim/view.ts); the panel reads id, kind, owner and training. */
  function building(id: number, kind: BuildingKind, training: TrainingView | null): BuildingView {
    return { id, kind, owner: 0, x: 3, y: 4, width: 2, height: 2, hp: 600, maxHp: 600, remembered: false, training };
  }
  const BUILDINGS = [building(1, "hq", null), building(2, "barracks", idle)];
  function panel(locked: LockedView, credits = PLENTY): SidePanelView {
    return { playerId: 0, credits, production: null, buildings: BUILDINGS, locked };
  }
  /** The Turret's tab and its place there; the tab every press in this block is made on. */
  const TAB = "defence";
  const TURRET = tabKinds(TAB).indexOf("turret");

  it("by its key gives no Command and names the button", () => {
    expect(sidePanelPress(panel(OPENING), null, TAB, AREA, { index: TURRET }, "left")).toBeNull();
    expect(lockedPress(panel(OPENING), null, TAB, AREA, { index: TURRET }, "left")).toBe("turret");
  });

  it("by a click does the same", () => {
    const rect = buildButtons(AREA, TAB)[TURRET]!.rect;
    const point = { point: { x: rect.x + 3, y: rect.y + 3 } };
    expect(sidePanelPress(panel(OPENING), null, TAB, AREA, point, "left")).toBeNull();
    expect(lockedPress(panel(OPENING), null, TAB, AREA, point, "left")).toBe("turret");
  });

  it("is no 'not enough Credits' moment, even with no Credits: Credits are not what is missing", () => {
    expect(creditsShortPress(panel(OPENING, 0), null, TAB, AREA, { index: TURRET }, "left")).toBe(false);
  });

  it("names nothing for a button that is not locked, for no button, or for a right-click", () => {
    expect(lockedPress(panel(OPENING), null, TAB, AREA, { index: tabKinds(TAB).indexOf("wall") }, "left")).toBeNull();
    expect(lockedPress(panel(NOTHING), null, TAB, AREA, { index: TURRET }, "left")).toBeNull();
    expect(lockedPress(panel(OPENING), null, TAB, AREA, { index: 20 }, "left")).toBeNull();
    expect(lockedPress(panel(OPENING), null, TAB, AREA, { index: TURRET }, "right")).toBeNull();
  });

  it("works the same on a train menu: the Rocket Gunner's key at a Barracks trains nothing and names the Vehicle Factory", () => {
    const gunner = trainButtons(AREA, "barracks").findIndex((b) => b.kind === "rocketGunner");
    expect(sidePanelPress(panel(OPENING), 2, TAB, AREA, { index: gunner }, "left")).toBeNull();
    expect(lockedPress(panel(OPENING), 2, TAB, AREA, { index: gunner }, "left")).toBe("rocketGunner");
    expect(creditsShortPress(panel(OPENING, 0), 2, TAB, AREA, { index: gunner }, "left")).toBe(false);
    expect(sidePanelPress(panel(NOTHING), 2, TAB, AREA, { index: gunner }, "left")).toEqual({
      type: "command",
      command: { type: "train", buildingId: 2, kind: "rocketGunner" },
    });
  });
});

describe("locked buttons against a real Match", () => {
  it("pressing every locked build key and train key spends nothing, and each unlocks when its Building stands", () => {
    const match = createMatch(openMap(40, 40), 1);
    setTestCredits(match, 0, PLENTY);
    addTestBuilding(match, 0, "barracks", { x: 10, y: 0 });
    const barracks = () => getPlayerView(match, 0).buildings.find((b) => b.owner === 0 && b.kind === "barracks")!;
    /** Presses a button as main.ts does: the Command the panel gives, if any, goes to the Match. */
    const press = (selected: number | null, index: number) => {
      const action = sidePanelPress(getPlayerView(match, 0), selected, "base", AREA, { index }, "left");
      if (action?.type === "command") expect(issueCommand(match, 0, action.command)).toEqual({ ok: true });
      return action;
    };
    const vehicleFactory = tabKinds("base").indexOf("vehicleFactory");
    expect(press(null, vehicleFactory)).toBeNull();
    expect(press(barracks().id, 1)).toBeNull();
    expect(getPlayerView(match, 0).credits).toBe(PLENTY);
    expect(getPlayerView(match, 0).production).toBeNull();
    expect(barracks().training!.queue).toEqual([]);

    addTestBuilding(match, 0, "powerPlant", { x: 14, y: 0 });
    expect(press(null, vehicleFactory)).not.toBeNull();
    expect(getPlayerView(match, 0).credits).toBe(PLENTY - BUILDING_STATS.vehicleFactory.cost);
    addTestBuilding(match, 0, "vehicleFactory", { x: 18, y: 0 });
    expect(press(barracks().id, 1)).not.toBeNull();
    expect(barracks().training!.queue).toEqual(["rocketGunner"]);
    expect(getPlayerView(match, 0).credits).toBe(PLENTY - BUILDING_STATS.vehicleFactory.cost - UNIT_STATS.rocketGunner.cost);
  });
});
