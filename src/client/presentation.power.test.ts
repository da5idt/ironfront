import { describe, expect, it } from "vitest";
import { advanceTick, createMatch, getPlayerView, type Match, type PlayerId } from "../sim";
import { openMap } from "../sim/testing/maps";
import { addTestBuilding, removeTestBuilding } from "../sim/testing/setup";
import { type Presentation, type PresentationEvent, present } from "./presentation";

/** Runs a real Match and shows a Player's view to the presentation module after every Tick, as the client does. */
function watch(match: Match, player: PlayerId = 0) {
  let state: Presentation = present(null, getPlayerView(match, player)).state;
  const events: PresentationEvent[] = [];
  return {
    events,
    run(ticks: number): void {
      for (let t = 0; t < ticks; t++) {
        advanceTick(match);
        const next = present(state, getPlayerView(match, player));
        state = next.state;
        events.push(...next.events);
      }
    },
  };
}

const shortEvents = (events: readonly PresentationEvent[]) => events.filter((e) => e.kind === "powerShort");

// openMap: Player 0 starts with its HQ (supplies 50) and a Refinery (draws 30).
describe("becoming short of power", () => {
  it("is told once, on the Tick the Player goes from enough to short, and not on the Ticks it stays short", () => {
    const match = createMatch(openMap(40, 40), 1);
    const seen = watch(match);
    seen.run(5);
    expect(shortEvents(seen.events)).toEqual([]);
    addTestBuilding(match, 0, "vehicleFactory", { x: 8, y: 0 });
    seen.run(1);
    expect(shortEvents(seen.events)).toEqual([{ kind: "powerShort" }]);
    seen.run(200);
    expect(shortEvents(seen.events)).toHaveLength(1);
    // Shorter still is not news either.
    addTestBuilding(match, 0, "barracks", { x: 0, y: 6 });
    seen.run(50);
    expect(shortEvents(seen.events)).toHaveLength(1);
  });

  it("is told again only after power came back and ran short once more", () => {
    const match = createMatch(openMap(40, 40), 1);
    const seen = watch(match);
    addTestBuilding(match, 0, "vehicleFactory", { x: 8, y: 0 });
    seen.run(20);
    addTestBuilding(match, 0, "powerPlant", { x: 0, y: 6 });
    seen.run(20);
    expect(shortEvents(seen.events)).toHaveLength(1);
    const plant = getPlayerView(match, 0).buildings.find((b) => b.owner === 0 && b.kind === "powerPlant")!;
    removeTestBuilding(match, plant.id);
    seen.run(1);
    expect(shortEvents(seen.events)).toHaveLength(2);
    seen.run(100);
    expect(shortEvents(seen.events)).toHaveLength(2);
  });

  it("is the Player's own news: the other Player going short of power tells this one nothing", () => {
    const match = createMatch(openMap(40, 40), 1);
    const seen = watch(match, 0);
    addTestBuilding(match, 1, "vehicleFactory", { x: 28, y: 30 });
    expect(getPlayerView(match, 1).power.short).toBe(true);
    seen.run(20);
    expect(shortEvents(seen.events)).toEqual([]);
  });
});
