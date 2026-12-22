import { describe, expect, it } from "vitest";
import { HQ_BUILDS, type ProductionView } from "../sim";
import { BUILD_TABS, FIRST_TAB, LONGEST_TAB, nextTab, readyTab, tabKinds, tabOf } from "./buildTabs";
import { keyAction, menuKeyLabel } from "./keys";

describe("the build tabs", () => {
  it("are Base and Defence, in that order, and the panel starts on Base", () => {
    expect(BUILD_TABS.map((tab) => [tab.id, tab.name])).toEqual([
      ["base", "Base"],
      ["defence", "Defence"],
    ]);
    expect(FIRST_TAB).toBe("base");
  });

  it("hold the Buildings the ticket names, top to bottom", () => {
    expect(tabKinds("base")).toEqual(["refinery", "powerPlant", "barracks", "vehicleFactory", "hospital"]);
    expect(tabKinds("defence")).toEqual(["turret", "wall"]);
  });

  it("hold everything the HQ builds once, and nothing it does not build", () => {
    const all = BUILD_TABS.flatMap((tab) => tab.kinds);
    expect([...all].sort()).toEqual([...HQ_BUILDS].sort());
    for (const kind of HQ_BUILDS) expect(tabKinds(tabOf(kind)!), kind).toContain(kind);
    expect(tabOf("hq")).toBeNull();
  });

  it("have a menu key for every button of the longest tab", () => {
    expect(LONGEST_TAB).toBe(5);
    for (let index = 0; index < LONGEST_TAB; index++) expect(menuKeyLabel(index), `button ${index}`).not.toBeNull();
    // Z is the top button of whichever tab is on show: the Refinery's on Base, the Turret's on Defence.
    const z = keyAction({ code: "KeyZ", ctrlKey: false, metaKey: false, altKey: false, shiftKey: false });
    expect(z).toEqual({ type: "menuButton", index: 0 });
    expect([tabKinds("base")[0], tabKinds("defence")[0]]).toEqual(["refinery", "turret"]);
  });

  it("follow one another round and round, as the Tab key steps through them", () => {
    expect(nextTab("base")).toBe("defence");
    expect(nextTab("defence")).toBe("base");
  });
});

describe("the mark on a tab that is not on show", () => {
  const production = (kind: ProductionView["kind"], ready: boolean): ProductionView => ({ kind, progress: ready ? 1 : 0.5, ready });

  it("is on the tab whose Building is ready to place", () => {
    expect(readyTab(production("turret", true), "base")).toBe("defence");
    expect(readyTab(production("wall", true), "base")).toBe("defence");
    expect(readyTab(production("barracks", true), "defence")).toBe("base");
  });

  it("is on no tab while that tab is the one on show: its button says it there", () => {
    expect(readyTab(production("turret", true), "defence")).toBeNull();
    expect(readyTab(production("barracks", true), "base")).toBeNull();
  });

  it("is not there while the Building is still being built", () => {
    expect(readyTab(production("turret", false), "base")).toBeNull();
  });

  it("goes when the Building is placed or cancelled: the HQ then has nothing in production", () => {
    expect(readyTab(null, "base")).toBeNull();
    expect(readyTab(null, "defence")).toBeNull();
  });
});
