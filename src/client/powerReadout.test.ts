import { describe, expect, it } from "vitest";
import { BUILDING_STATS, type BuildingKind, type PowerView } from "../sim";
import { POWER_FINE, POWER_SHORT } from "./palette";
import { powerButtonLabel, powerReadout } from "./powerReadout";

/** A Player's power as its view carries it (PowerView in src/sim/power.ts): short exactly when draw is more than supply. */
const power = (supply: number, draw: number): PowerView => ({ supply, draw, short: draw > supply });

describe("the power readout", () => {
  it("says draw and supply as numbers on one line", () => {
    expect(powerReadout(power(50, 30)).text).toBe("Power 30 / 50");
    expect(powerReadout(power(250, 160)).text).toBe("Power 160 / 250");
  });

  it("turns the warning colour exactly when draw is more than supply", () => {
    expect(POWER_SHORT).not.toBe(POWER_FINE);
    for (let supply = 0; supply <= 300; supply += 50) {
      for (let draw = 0; draw <= 300; draw += 10) {
        const readout = powerReadout(power(supply, draw));
        expect(readout.colour, `draw ${draw} of ${supply}`).toBe(draw > supply ? POWER_SHORT : POWER_FINE);
        expect(readout.short, `draw ${draw} of ${supply}`).toBe(draw > supply);
      }
    }
    // Level is not short.
    expect(powerReadout(power(50, 50)).colour).toBe(POWER_FINE);
    expect(powerReadout(power(50, 51)).colour).toBe(POWER_SHORT);
  });

  it("says so in words too when short, so the colour is not the only sign", () => {
    expect(powerReadout(power(50, 70)).text).toBe("Power 70 / 50 short");
  });

  it("fills its bar by the share of the supply that is drawn, and to the end when short or with no supply", () => {
    expect(powerReadout(power(50, 0)).barShare).toBe(0);
    expect(powerReadout(power(50, 30)).barShare).toBeCloseTo(0.6);
    expect(powerReadout(power(100, 100)).barShare).toBe(1);
    expect(powerReadout(power(100, 180)).barShare).toBe(1);
    expect(powerReadout(power(0, 20)).barShare).toBe(1);
    expect(powerReadout(power(0, 0)).barShare).toBe(0);
  });
});

describe("what a build button says about power", () => {
  it("shows a Building's draw, or its supply for the Power Plant", () => {
    const labels = (Object.keys(BUILDING_STATS) as BuildingKind[]).map((kind) => [kind, powerButtonLabel(kind)]);
    expect(labels).toEqual([
      ["hq", { text: "+50", supplies: true }],
      ["refinery", { text: "-30", supplies: false }],
      ["barracks", { text: "-20", supplies: false }],
      ["vehicleFactory", { text: "-40", supplies: false }],
      ["turret", { text: "-20", supplies: false }],
      ["hospital", { text: "-20", supplies: false }],
      ["powerPlant", { text: "+100", supplies: true }],
      // A Wall does neither, so its button shows no power mark.
      ["wall", null],
    ]);
  });
});
