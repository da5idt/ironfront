import { describe, expect, it } from "vitest";
import { RIVERFORD } from "../game/maps/riverford";
import {
  advanceTick,
  type BuildingKind,
  createMatch,
  getMatchStatus,
  getPlayerView,
  issueCommand,
  OPPONENT,
  PREREQUISITES,
  TICKS_PER_SECOND,
} from "../sim";
import { removeTestBuilding, setTestCredits } from "../sim/testing/setup";
import { BUILD_ORDER } from "./economy";
import { createOpponent, THINK_EVERY_TICKS } from "./opponent";
import { base as stagedBase, play, PLENTY, SECONDS } from "./testing/stage";

// The Opponent following the prerequisites: its build order read against the
// table, staged bases through its own seam (its Player view in, Commands out),
// and a whole Match.

describe("Computer Opponent's build order", () => {
  it("is one the prerequisite table allows: each step's Building needs only what the steps before it left standing", () => {
    // What every Player starts a Match with.
    const standing = new Set<BuildingKind>(["hq", "refinery"]);
    for (const [kind] of BUILD_ORDER) {
      const missing = (PREREQUISITES.buildings[kind] ?? []).filter((need) => !standing.has(need));
      expect(missing, `${kind} comes before what it needs`).toEqual([]);
      standing.add(kind);
    }
  });

  it("still opens with the Barracks, and still ends with a second Refinery, a Vehicle Factory and a Turret standing", () => {
    expect(BUILD_ORDER[0]).toEqual(["barracks", 1]);
    expect(Object.fromEntries(BUILD_ORDER)).toMatchObject({ refinery: 2, vehicleFactory: 1, turret: 1 });
  });
});

describe("Computer Opponent with a base that has lost Buildings", () => {
  const SITES = [
    { x: 10, y: 0 },
    { x: 14, y: 0 },
    { x: 0, y: 10 },
    { x: 10, y: 10 },
    { x: 0, y: 14 },
    { x: 4, y: 14 },
  ];
  /** Every Building its base may hold beside the HQ; each subset is a base that has lost the rest. */
  const KINDS: readonly BuildingKind[] = ["barracks", "refinery", "vehicleFactory", "turret", "hospital", "powerPlant"];
  const SUBSETS = Array.from({ length: 1 << KINDS.length }, (_, bits) => KINDS.filter((_, i) => bits & (1 << i)));

  it("never starts a Building that is locked, whichever of its Buildings are gone, and gets back to a Vehicle Factory", () => {
    for (const kept of SUBSETS) {
      // No Power Plant but one it kept, and no Refinery but one it kept: the starting one is taken away.
      const match = stagedBase(kept, SITES, undefined, []);
      const view = getPlayerView(match, 0);
      const refineries = view.buildings.filter((b) => b.owner === 0 && b.kind === "refinery");
      removeTestBuilding(match, refineries[0]!.id);
      setTestCredits(match, 0, PLENTY);
      // `play` holds every Command to be accepted; the check here is that it goes by its own view's locked list.
      const given = play(match, createOpponent(0, 1), 150 * SECONDS, {
        before: (command) => {
          if (command.type !== "startBuilding") return;
          expect(getPlayerView(match, 0).locked.buildings[command.kind], `${command.kind} with ${kept.join(", ")}`).toBeUndefined();
        },
      });
      const started = given.flatMap((g) => (g.command.type === "startBuilding" ? [g.command.kind] : []));
      const has = (kind: BuildingKind) => kept.includes(kind) || started.includes(kind);
      expect(has("vehicleFactory"), `with ${kept.join(", ") || "only its HQ"}: ${started.join(", ")}`).toBe(true);
    }
  }, 60_000);

  it("puts the Power Plant back before it goes on with its order, even when its supply covers the next Building", () => {
    // A Barracks and no Refinery: the Refinery its order wants would leave it level at 50, so power alone
    // asks for no Power Plant. The order does, as the Vehicle Factory further on needs one.
    const match = stagedBase(["barracks"], SITES, undefined, []);
    const refinery = getPlayerView(match, 0).buildings.find((b) => b.owner === 0 && b.kind === "refinery")!;
    removeTestBuilding(match, refinery.id);
    setTestCredits(match, 0, PLENTY);
    expect(getPlayerView(match, 0).power).toEqual({ supply: 50, draw: 20, short: false });
    const given = play(match, createOpponent(0, 1), 60 * SECONDS);
    const started = given.flatMap((g) => (g.command.type === "startBuilding" ? [g.command.kind] : []));
    expect(started.slice(0, 2)).toEqual(["powerPlant", "refinery"]);
  });
});

describe("Computer Opponent following the prerequisites over a whole Match on Riverford", () => {
  const MINUTES = 60 * TICKS_PER_SECOND;

  it("has no Command rejected, and starts its Barracks, its Refinery and its first wave when it did before", () => {
    const match = createMatch(RIVERFORD, 7);
    const opponent = createOpponent(1, 7);
    const rejected: string[] = [];
    const firstStart = new Map<BuildingKind, number>();
    let firstWave: number | null = null;
    for (let t = 0; t < 20 * MINUTES && getMatchStatus(match).state === "running"; t++) {
      if (t % THINK_EVERY_TICKS === 0) {
        const view = getPlayerView(match, 1);
        for (const command of opponent.think(view)) {
          const result = issueCommand(match, 1, command);
          if (!result.ok) rejected.push(`${view.tick} ${JSON.stringify(command)}: ${result.reason}`);
          if (command.type === "startBuilding" && !firstStart.has(command.kind)) firstStart.set(command.kind, view.tick);
          if (firstWave === null && command.type === "attackMove" && command.unitIds.length >= 3) firstWave = view.tick;
        }
      }
      advanceTick(match);
    }
    expect(rejected).toEqual([]);
    // The Barracks on the Match's first Tick, as on main before round 3.
    expect(firstStart.get("barracks")).toBe(0);
    // The Refinery on the Tick it started before prerequisites: they hold nothing up, as a Refinery needs
    // nothing and the Power Plant the Vehicle Factory needs was already built here. (On main before power it
    // started at 210; the 250 Ticks since are the Power Plant that keeps the Opponent out of being short, #92.)
    expect(firstStart.get("powerPlant")).toBe(210);
    expect(firstStart.get("refinery")).toBe(460);
    expect(firstStart.get("vehicleFactory")).toBe(1490);
    expect(firstWave).toBe(OPPONENT.firstWaveTick);
    expect(getMatchStatus(match)).toEqual({ state: "victory", winner: 1 });
  }, 60_000);
});
