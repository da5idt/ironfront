import { describe, expect, it } from "vitest";
import { TRAINS } from "../sim";
import { BUILD_BUTTON_HEIGHT, BUTTON_MARGIN, buildButtons, buildTabRects } from "./buildPanel";
import { BUILD_TABS, LONGEST_TAB } from "./buildTabs";
import { menuButtonParts } from "./buttonPainter";
import {
  BUTTONS_HEADER,
  computeLayout,
  contains,
  EDGE_PX,
  edgeScroll,
  HINT_BUTTON_HEIGHT,
  LEAST_BUTTON_HEIGHT,
  menuRoomNeeded,
  MINIMAP_MARGIN,
  MINIMAP_MOST_GIVEN,
  PANEL_EDGE_SCROLL_PX,
  PANEL_WIDTH,
  POWER_READOUT_HEIGHT,
  SOUND_STRIP_COMPACT_HEIGHT,
  SOUND_STRIP_HEIGHT,
  toMapView,
  TRAIN_MENU_SLOTS,
  WANTED_MENU_ROOM,
} from "./layout";
import { sellButton } from "./sellPanel";
import { trainButtons } from "./trainPanel";

describe("the side panel on a short window", () => {
  // 657 is a 1366x768 laptop less the browser's own bars; 600 is the shortest window the game is laid out for.
  const HEIGHTS = [1080, 800, 720, 706, 657, 600, 540, 480, 360, 260];
  /** The minimap at its whole size, as wide as the panel's inside. */
  const WHOLE_MINIMAP = PANEL_WIDTH - MINIMAP_MARGIN * 2;
  /** Everything above the menu with the minimap whole: the minimap with its margins, then the power line. */
  const ABOVE_MENU = 220 + POWER_READOUT_HEIGHT;
  /** Every build button on every tab, as one window height lays them out. */
  const everyTab = (height: number) => {
    const l = computeLayout({ width: 1366, height });
    return { l, tabs: BUILD_TABS.map((tab) => buildButtons(l.buttons, tab.id).map((b) => b.rect)) };
  };

  it("has five build buttons at most on a tab, and six places in the longest train menu with its Sell button", () => {
    expect(LONGEST_TAB).toBe(5);
    expect(TRAIN_MENU_SLOTS).toBe(6);
    for (const kinds of Object.values(TRAINS)) expect(TRAIN_MENU_SLOTS).toBeGreaterThanOrEqual(kinds.length + 1);
  });

  it("shows every build button its line of hint and the whole sound strip at 1366x657 and at 1280x800", () => {
    for (const screen of [{ width: 1366, height: 657 }, { width: 1280, height: 800 }]) {
      const at = `${screen.width}x${screen.height}`;
      const l = computeLayout(screen);
      expect(l.soundStrip.height, at).toBe(SOUND_STRIP_HEIGHT);
      for (const tab of BUILD_TABS) {
        const rects = buildButtons(l.buttons, tab.id).map((b) => b.rect);
        expect(rects, at).toHaveLength(tab.kinds.length);
        for (const rect of rects) {
          expect(rect.height, `${at} ${tab.name}`).toBeGreaterThanOrEqual(HINT_BUTTON_HEIGHT);
          expect(menuButtonParts(rect.height).hintYs.length, `${at} ${tab.name}`).toBeGreaterThanOrEqual(1);
        }
      }
    }
  });

  it("has the minimap give up about a dozen pixels at 1366x657, and none at 1280x800", () => {
    // By the layout's numbers: minimap 220, power line 22, tab row 22, five buttons of 52 with four gaps of 4, strip 128.
    expect(220 + POWER_READOUT_HEIGHT + WANTED_MENU_ROOM + SOUND_STRIP_HEIGHT).toBe(668);
    const short = computeLayout({ width: 1366, height: 657 });
    expect(short.minimap.width).toBe(WHOLE_MINIMAP - 11);
    expect(short.minimap.height).toBe(short.minimap.width);
    const tall = computeLayout({ width: 1280, height: 800 });
    expect(tall.minimap).toEqual({ x: MINIMAP_MARGIN, y: MINIMAP_MARGIN, width: WHOLE_MINIMAP, height: WHOLE_MINIMAP });
  });

  it("never takes more than its most from the minimap, keeps it square and in the middle of the panel", () => {
    expect(MINIMAP_MOST_GIVEN).toBeLessThanOrEqual(16);
    for (let height = 0; height <= 900; height++) {
      const { minimap, panel } = computeLayout({ width: 1024, height });
      expect(minimap.width, `window height ${height}`).toBe(minimap.height);
      expect(minimap.width, `window height ${height}`).toBeGreaterThanOrEqual(WHOLE_MINIMAP - MINIMAP_MOST_GIVEN);
      expect(minimap.width, `window height ${height}`).toBeLessThanOrEqual(WHOLE_MINIMAP);
      expect(minimap.y).toBe(MINIMAP_MARGIN);
      const left = minimap.x - panel.x;
      const right = panel.x + panel.width - (minimap.x + minimap.width);
      expect(Math.abs(left - right), `window height ${height}`).toBeLessThanOrEqual(1);
    }
  });

  it("only shrinks the minimap where that keeps the hint lines: a window with room, or too short for them anyway, has it whole", () => {
    const given = (height: number) => WHOLE_MINIMAP - computeLayout({ width: 1024, height }).minimap.width;
    // 668 fits everything; each pixel less comes off the minimap, down to its most.
    expect([900, 668, 667, 660, 657, 652].map(given)).toEqual([0, 0, 1, 8, 11, MINIMAP_MOST_GIVEN]);
    // One less and the strip steps down instead, which gives the menu all the room it wants.
    expect(given(651)).toBe(0);
    expect(given(600)).toBe(0);
    expect(given(300)).toBe(0);
  });

  it("keeps every build button of every tab between the tab row and the sound strip, one under the other", () => {
    for (const height of HEIGHTS) {
      const { l, tabs } = everyTab(height);
      for (const rects of tabs) {
        expect(rects[0]!.y).toBeGreaterThanOrEqual(l.buttons.y + Math.min(BUTTONS_HEADER, l.buttons.height));
        for (let i = 1; i < rects.length; i++) {
          expect(rects[i]!.y).toBeGreaterThanOrEqual(rects[i - 1]!.y + rects[i - 1]!.height);
        }
        const last = rects.at(-1)!;
        expect(last.y + last.height, `window height ${height}`).toBeLessThanOrEqual(l.soundStrip.y);
      }
    }
  });

  it("sizes both tabs' buttons alike, by the longer tab, so they do not change size from tab to tab", () => {
    for (const height of HEIGHTS) {
      const { tabs } = everyTab(height);
      const [base, defence] = tabs;
      expect(defence, `window height ${height}`).toEqual(base!.slice(0, defence!.length));
    }
  });

  it("fits the minimap, the power line, the tab row, every button and the sound strip on a laptop window, none over another or cut off", () => {
    const screens = [
      { width: 1366, height: 657, button: 52 },
      { width: 1280, height: 800, button: 78 },
    ];
    for (const screen of screens) {
      const at = `${screen.width}x${screen.height}`;
      const l = computeLayout(screen);
      const rects = buildButtons(l.buttons, "base").map((b) => b.rect);
      expect(rects).toHaveLength(5);
      expect(rects.map((r) => r.height), at).toEqual(Array.from({ length: 5 }, () => screen.button));
      const tabRow = buildTabRects(l.buttons).map((tab) => tab.rect);
      // Top to bottom: minimap, the power line, the tab row, the buttons, the strip, the window's end.
      const parts = [l.minimap, l.power, tabRow[0]!, ...rects, l.soundStrip];
      for (let i = 1; i < parts.length; i++) {
        expect(parts[i]!.y, `${at} part ${i}`).toBeGreaterThanOrEqual(parts[i - 1]!.y + parts[i - 1]!.height);
      }
      expect(l.soundStrip.y + l.soundStrip.height, at).toBe(screen.height);
      for (const r of [...parts, ...tabRow]) {
        expect(r.x, at).toBeGreaterThanOrEqual(l.panel.x);
        expect(r.x + r.width, at).toBeLessThanOrEqual(l.panel.x + l.panel.width);
      }
    }
  });

  it("puts the power line right under the minimap, as wide as the panel's inside, at any height", () => {
    for (const height of HEIGHTS) {
      const l = computeLayout({ width: 1366, height });
      expect(l.power).toEqual({
        x: MINIMAP_MARGIN,
        y: l.minimap.y + l.minimap.height + MINIMAP_MARGIN,
        width: WHOLE_MINIMAP,
        height: POWER_READOUT_HEIGHT,
      });
      expect(l.buttons.y).toBe(l.power.y + l.power.height);
    }
    expect(POWER_READOUT_HEIGHT).toBeGreaterThanOrEqual(18);
  });

  it("works out a menu's least room from the number of buttons", () => {
    // A heading or tab row of 22, then each button 42 tall with 4 between.
    expect(menuRoomNeeded(4)).toBe(202);
    expect(menuRoomNeeded(5)).toBe(248);
    expect(menuRoomNeeded(6)).toBe(294);
    expect(menuRoomNeeded(1)).toBe(64);
    // And with taller buttons: five with a line of hint each, the build menu the layout plans for.
    expect(menuRoomNeeded(LONGEST_TAB, HINT_BUTTON_HEIGHT)).toBe(298);
    expect(WANTED_MENU_ROOM).toBe(298);
    // That room also holds the longest train menu at the least height a button is held to.
    expect(WANTED_MENU_ROOM).toBeGreaterThanOrEqual(menuRoomNeeded(TRAIN_MENU_SLOTS));
  });

  it("gives every part of a button to the buttons and none of it to the sound strip or the power line", () => {
    for (const height of [800, 657, 600]) {
      const { l, tabs } = everyTab(height);
      for (const rect of tabs.flat()) {
        const x = rect.x + rect.width / 2;
        for (const y of [rect.y, rect.y + rect.height - 1]) {
          expect(contains(l.buttons, x, y), `window height ${height}`).toBe(true);
          expect(contains(l.soundStrip, x, y), `window height ${height}`).toBe(false);
          expect(contains(l.power, x, y), `window height ${height}`).toBe(false);
        }
      }
    }
  });

  it("keeps the build buttons full size where there is room, and with their line of hint down to a 600 pixel window", () => {
    const heightAt = (height: number) => buildButtons(computeLayout({ width: 1366, height }).buttons, "base")[0]!.rect.height;
    expect(heightAt(1080)).toBe(BUILD_BUTTON_HEIGHT);
    // Name, key with cost and one line of hint take 52 pixels.
    for (const height of [800, 657, 600]) expect(heightAt(height), `window height ${height}`).toBeGreaterThanOrEqual(52);
  });

  it("gives up the sound strip, in two steps, before the build buttons lose their line of hint", () => {
    const at = (height: number) => {
      const l = computeLayout({ width: 1024, height });
      return { strip: l.soundStrip.height, button: buildButtons(l.buttons, "base")[0]!.rect.height };
    };
    // With the minimap giving its most, the whole strip needs a 652 pixel window and its mute-all button 558.
    const whole = ABOVE_MENU - MINIMAP_MOST_GIVEN + WANTED_MENU_ROOM + SOUND_STRIP_HEIGHT;
    const compact = ABOVE_MENU - MINIMAP_MOST_GIVEN + WANTED_MENU_ROOM + SOUND_STRIP_COMPACT_HEIGHT;
    expect([whole, compact]).toEqual([652, 558]);
    for (const height of [1080, 800, 657, whole]) {
      expect(at(height).strip, `window height ${height}`).toBe(SOUND_STRIP_HEIGHT);
      expect(at(height).button, `window height ${height}`).toBeGreaterThanOrEqual(HINT_BUTTON_HEIGHT);
    }
    // ...then only its mute-all button...
    for (const height of [whole - 1, 600, compact]) {
      expect(at(height).strip, `window height ${height}`).toBe(SOUND_STRIP_COMPACT_HEIGHT);
      expect(at(height).button, `window height ${height}`).toBeGreaterThanOrEqual(HINT_BUTTON_HEIGHT);
    }
    // ...then none of it (the M key still mutes).
    for (const height of [compact - 1, 540, 400]) expect(at(height).strip, `window height ${height}`).toBe(0);
  });

  it("keeps the minimap, the power line, the buttons and the sound strip inside the window and off each other at any height", () => {
    for (let height = 0; height <= 900; height += 7) {
      const { l, tabs } = everyTab(height);
      expect(l.power.y, `window height ${height}`).toBeGreaterThanOrEqual(l.minimap.y + l.minimap.height);
      expect(l.buttons.y, `window height ${height}`).toBeGreaterThanOrEqual(l.power.y + l.power.height);
      expect(l.buttons.height, `window height ${height}`).toBeGreaterThanOrEqual(0);
      for (const rects of tabs) {
        const last = rects.at(-1)!;
        expect(last.y + last.height, `window height ${height}`).toBeLessThanOrEqual(l.soundStrip.y);
      }
      expect(l.soundStrip.y, `window height ${height}`).toBe(l.buttons.y + l.buttons.height);
      // A strip that shows at all shows whole: it never hangs off the bottom of the window.
      if (l.soundStrip.height > 0) {
        expect(l.soundStrip.y + l.soundStrip.height, `window height ${height}`).toBe(height);
      }
    }
  });

  it("sizes a train menu by the longest train menu, not by the build tabs: its buttons stay above the strip and usable", () => {
    for (const height of [800, 657, 600]) {
      const l = computeLayout({ width: 1366, height });
      const train = trainButtons(l.buttons, "vehicleFactory").map((b) => b.rect);
      expect(train).toHaveLength(5);
      const sell = sellButton(l.buttons, "vehicleFactory");
      expect(sell.y + sell.height, `window height ${height}`).toBeLessThanOrEqual(l.soundStrip.y);
      // The whole strip stays under the train menu too: the layout is the same whichever menu shows.
      for (const rect of [...train, sell]) expect(rect.height, `window height ${height}`).toBeGreaterThanOrEqual(LEAST_BUTTON_HEIGHT);
      // A train button starts where a build button does, under a heading as tall as the tab row.
      expect(train[0]!.y).toBe(buildButtons(l.buttons, "base")[0]!.rect.y);
    }
  });
});

describe("screen layout", () => {
  it("puts the panel on the left with the minimap above the buttons, and the Map view fills the rest", () => {
    const l = computeLayout({ width: 1280, height: 800 });
    expect(l.panel).toEqual({ x: 0, y: 0, width: PANEL_WIDTH, height: 800 });
    expect(l.mapView).toEqual({ x: PANEL_WIDTH, y: 0, width: 1280 - PANEL_WIDTH, height: 800 });
    expect(l.minimap.x + l.minimap.width).toBeLessThan(PANEL_WIDTH);
    expect(l.minimap.width).toBe(l.minimap.height);
    expect(l.buttons.x).toBe(0);
    expect(l.buttons.y).toBeGreaterThan(l.minimap.y + l.minimap.height);
    expect(contains(l.minimap, l.minimap.x, l.minimap.y)).toBe(true);
    expect(contains(l.mapView, PANEL_WIDTH - 1, 10)).toBe(false);
    expect(contains(l.mapView, PANEL_WIDTH, 10)).toBe(true);
  });

  it("turns a screen point into a point in the Map view", () => {
    const l = computeLayout({ width: 1280, height: 800 });
    expect(toMapView(l, { x: PANEL_WIDTH, y: 0 })).toEqual({ x: 0, y: 0 });
    expect(toMapView(l, { x: PANEL_WIDTH + 30, y: 40 })).toEqual({ x: 30, y: 40 });
  });
});

describe("edge scrolling", () => {
  const l = computeLayout({ width: 1280, height: 800 });
  const still = { dx: 0, dy: 0 };

  it("scrolls at the top, right and bottom screen edges over the Map view", () => {
    expect(edgeScroll(l, { x: 600, y: 0 })).toEqual({ dx: 0, dy: -1 });
    expect(edgeScroll(l, { x: 1279, y: 400 })).toEqual({ dx: 1, dy: 0 });
    expect(edgeScroll(l, { x: 600, y: 799 })).toEqual({ dx: 0, dy: 1 });
    expect(edgeScroll(l, { x: 1279, y: 799 })).toEqual({ dx: 1, dy: 1 });
    expect(edgeScroll(l, { x: 1280 - EDGE_PX - 1, y: 400 })).toEqual(still);
  });

  it("does not scroll in the middle of the Map view or at its edge beside the panel", () => {
    expect(edgeScroll(l, { x: 600, y: 400 })).toEqual(still);
    expect(edgeScroll(l, { x: PANEL_WIDTH, y: 400 })).toEqual(still);
  });

  it("never scrolls over the panel, its buttons or the minimap, even at the top and bottom", () => {
    expect(edgeScroll(l, { x: l.minimap.x + 5, y: l.minimap.y + 5 })).toEqual(still);
    expect(edgeScroll(l, { x: 100, y: 0 })).toEqual(still);
    expect(edgeScroll(l, { x: 100, y: 799 })).toEqual(still);
    expect(edgeScroll(l, { x: PANEL_WIDTH - 1, y: 400 })).toEqual(still);
  });

  it("scrolls left only from a strip at the panel's outer edge, narrower than the margin round the buttons", () => {
    expect(PANEL_EDGE_SCROLL_PX).toBeLessThan(BUTTON_MARGIN);
    expect(edgeScroll(l, { x: 0, y: 400 })).toEqual({ dx: -1, dy: 0 });
    expect(edgeScroll(l, { x: 0, y: 0 })).toEqual({ dx: -1, dy: 0 });
    expect(edgeScroll(l, { x: PANEL_EDGE_SCROLL_PX, y: 400 })).toEqual(still);
  });

  it("does not scroll when the mouse is outside the window", () => {
    expect(edgeScroll(l, null)).toEqual(still);
  });
});
