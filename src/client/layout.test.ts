import { describe, expect, it } from "vitest";
import { HQ_BUILDS } from "../sim";
import { BUILD_BUTTON_HEIGHT, BUTTON_MARGIN, buildButtons } from "./buildPanel";
import {
  computeLayout,
  contains,
  EDGE_PX,
  edgeScroll,
  MENU_SLOTS,
  menuRoomNeeded,
  PANEL_EDGE_SCROLL_PX,
  PANEL_WIDTH,
  POWER_READOUT_HEIGHT,
  SOUND_STRIP_COMPACT_HEIGHT,
  SOUND_STRIP_HEIGHT,
  toMapView,
} from "./layout";
import { trainButtons } from "./trainPanel";

describe("the side panel on a short window", () => {
  // 657 is a 1366x768 laptop less the browser's own bars; 600 is the shortest window the game is laid out for.
  const HEIGHTS = [1080, 800, 720, 706, 657, 600, 540, 480, 360, 260];
  /** One button for each thing the HQ builds: the longest menu. */
  const BUTTONS = HQ_BUILDS.length;
  /** Everything above the menu: the minimap with its margins, then the power line. */
  const ABOVE_MENU = 220 + POWER_READOUT_HEIGHT;
  const LEAST_MENU = menuRoomNeeded(BUTTONS);

  it("has seven build buttons, the sixth the Power Plant's and the seventh the Wall's", () => {
    expect(BUTTONS).toBe(7);
    const kinds = buildButtons(computeLayout({ width: 1366, height: 657 }).buttons).map((b) => b.kind);
    expect(kinds.slice(5)).toEqual(["powerPlant", "wall"]);
  });

  it("keeps every build button between the power line and the sound strip, one under the other", () => {
    for (const height of HEIGHTS) {
      const l = computeLayout({ width: 1366, height });
      const rects = buildButtons(l.buttons).map((b) => b.rect);
      expect(rects).toHaveLength(BUTTONS);
      expect(rects[0]!.y).toBeGreaterThanOrEqual(l.power.y + l.power.height);
      for (let i = 1; i < rects.length; i++) {
        expect(rects[i]!.y).toBeGreaterThanOrEqual(rects[i - 1]!.y + rects[i - 1]!.height);
      }
      const last = rects.at(-1)!;
      expect(last.y + last.height, `window height ${height}`).toBeLessThanOrEqual(l.soundStrip.y);
    }
  });

  it("fits the minimap, the power line, every button and the sound strip on a laptop window, none over another or cut off", () => {
    // The whole strip where the window is tall enough; on the short laptop window it is down to its mute-all button.
    // With seven buttons that window's are 48 tall: name, key with cost and bar, and no line of hint (which needs 52).
    const screens = [
      { width: 1366, height: 657, strip: SOUND_STRIP_COMPACT_HEIGHT, button: 48 },
      { width: 1280, height: 800, strip: SOUND_STRIP_HEIGHT, button: 55 },
    ];
    for (const screen of screens) {
      const at = `${screen.width}x${screen.height}`;
      const l = computeLayout(screen);
      const rects = buildButtons(l.buttons).map((b) => b.rect);
      expect(rects).toHaveLength(7);
      expect(rects.map((r) => r.height), at).toEqual(Array.from({ length: 7 }, () => screen.button));
      expect(l.soundStrip.height, at).toBe(screen.strip);
      // Top to bottom: minimap, the power line, the buttons, the strip, the window's end.
      const parts = [l.minimap, l.power, ...rects, l.soundStrip];
      for (let i = 1; i < parts.length; i++) {
        expect(parts[i]!.y, `${at} part ${i}`).toBeGreaterThanOrEqual(parts[i - 1]!.y + parts[i - 1]!.height);
      }
      expect(l.soundStrip.y + l.soundStrip.height, at).toBe(screen.height);
      for (const r of parts) {
        expect(r.x, at).toBeGreaterThanOrEqual(l.panel.x);
        expect(r.x + r.width, at).toBeLessThanOrEqual(l.panel.x + l.panel.width);
      }
    }
  });

  it("puts the power line right under the minimap, as wide as the panel's inside, at any height", () => {
    for (const height of HEIGHTS) {
      const l = computeLayout({ width: 1366, height });
      expect(l.power).toEqual({ x: l.minimap.x, y: 220, width: l.minimap.width, height: POWER_READOUT_HEIGHT });
      expect(l.buttons.y).toBe(l.power.y + l.power.height);
    }
    expect(POWER_READOUT_HEIGHT).toBeGreaterThanOrEqual(18);
  });

  it("works out the menu's least room from the number of buttons", () => {
    // A heading of 20, then each button 42 tall with 4 between.
    expect(menuRoomNeeded(4)).toBe(200);
    expect(menuRoomNeeded(5)).toBe(246);
    expect(menuRoomNeeded(6)).toBe(292);
    expect(menuRoomNeeded(7)).toBe(338);
    expect(menuRoomNeeded(1)).toBe(62);
    // The longest menu is the HQ's, and the layout plans for it.
    expect(MENU_SLOTS).toBe(BUTTONS);
    const strip = (height: number) => computeLayout({ width: 1024, height }).soundStrip.height;
    // What is above the menu, the menu's least room, and the strip.
    expect(strip(ABOVE_MENU + LEAST_MENU + SOUND_STRIP_HEIGHT)).toBe(SOUND_STRIP_HEIGHT);
    expect(strip(ABOVE_MENU + LEAST_MENU + SOUND_STRIP_HEIGHT - 1)).toBe(SOUND_STRIP_COMPACT_HEIGHT);
  });

  it("gives every part of a button to the buttons and none of it to the sound strip or the power line", () => {
    for (const height of [800, 657, 600]) {
      const l = computeLayout({ width: 1366, height });
      for (const { rect } of buildButtons(l.buttons)) {
        const x = rect.x + rect.width / 2;
        for (const y of [rect.y, rect.y + rect.height - 1]) {
          expect(contains(l.buttons, x, y), `window height ${height}`).toBe(true);
          expect(contains(l.soundStrip, x, y), `window height ${height}`).toBe(false);
          expect(contains(l.power, x, y), `window height ${height}`).toBe(false);
        }
      }
    }
  });

  it("keeps the buttons full size where there is room, and tall enough to read down to a 600 pixel window", () => {
    const heightAt = (height: number) => buildButtons(computeLayout({ width: 1366, height }).buttons)[0]!.rect.height;
    expect(heightAt(1080)).toBe(BUILD_BUTTON_HEIGHT);
    // Name, key with cost and one line of hint take 52 pixels.
    expect(heightAt(800)).toBeGreaterThanOrEqual(52);
    // Name, key with cost and progress bar, clear of each other, take 42: seven buttons leave no more on a laptop window.
    expect(heightAt(657)).toBeGreaterThanOrEqual(42);
    expect(heightAt(600)).toBeGreaterThanOrEqual(42);
  });

  it("gives up the sound strip, in two steps, before the buttons get too small to use", () => {
    // 42 pixels is a button with its name, its key and cost, and its progress bar clear of each other.
    const at = (height: number) => {
      const l = computeLayout({ width: 1024, height });
      return { strip: l.soundStrip.height, button: buildButtons(l.buttons)[0]!.rect.height };
    };
    const whole = ABOVE_MENU + LEAST_MENU + SOUND_STRIP_HEIGHT;
    const compact = ABOVE_MENU + LEAST_MENU + SOUND_STRIP_COMPACT_HEIGHT;
    // With seven buttons and the power line the whole strip needs a 708 pixel window, and its mute-all button 614.
    expect([whole, compact]).toEqual([708, 614]);
    // The whole strip while the buttons keep their least height beside it...
    for (const height of [1080, 800, whole]) {
      expect(at(height).strip, `window height ${height}`).toBe(SOUND_STRIP_HEIGHT);
      expect(at(height).button, `window height ${height}`).toBeGreaterThanOrEqual(42);
    }
    // ...then only its mute-all button...
    for (const height of [whole - 1, 657, compact]) {
      expect(at(height).strip, `window height ${height}`).toBe(SOUND_STRIP_COMPACT_HEIGHT);
      expect(at(height).button, `window height ${height}`).toBeGreaterThanOrEqual(42);
    }
    // ...then none of it (the M key still mutes).
    for (const height of [compact - 1, 600, ABOVE_MENU + LEAST_MENU]) {
      expect(at(height).strip, `window height ${height}`).toBe(0);
      expect(at(height).button, `window height ${height}`).toBeGreaterThanOrEqual(42);
    }
  });

  it("keeps the minimap, the power line, the buttons and the sound strip inside the window and off each other at any height", () => {
    for (let height = 0; height <= 900; height += 7) {
      const l = computeLayout({ width: 1024, height });
      const rects = buildButtons(l.buttons).map((b) => b.rect);
      expect(l.power.y, `window height ${height}`).toBeGreaterThanOrEqual(l.minimap.y + l.minimap.height);
      expect(l.buttons.y, `window height ${height}`).toBeGreaterThanOrEqual(l.power.y + l.power.height);
      expect(l.buttons.height, `window height ${height}`).toBeGreaterThanOrEqual(0);
      expect(rects).toHaveLength(BUTTONS);
      const last = rects.at(-1)!;
      expect(last.y + last.height, `window height ${height}`).toBeLessThanOrEqual(l.soundStrip.y);
      expect(l.soundStrip.y, `window height ${height}`).toBe(l.buttons.y + l.buttons.height);
      // A strip that shows at all shows whole: it never hangs off the bottom of the window.
      if (l.soundStrip.height > 0) {
        expect(l.soundStrip.y + l.soundStrip.height, `window height ${height}`).toBe(height);
      }
    }
  });

  it("sizes the train buttons like the build buttons", () => {
    for (const height of [800, 657, 600]) {
      const area = computeLayout({ width: 1366, height }).buttons;
      const train = trainButtons(area, "vehicleFactory").map((b) => b.rect);
      expect(train.length).toBeGreaterThanOrEqual(3);
      expect(train).toEqual(
        buildButtons(area)
          .slice(0, train.length)
          .map((b) => b.rect),
      );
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
