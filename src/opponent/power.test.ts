import { describe, expect, it } from "vitest";
import { RIVERFORD } from "../game/maps/riverford";
import {
  advanceTick,
  type BuildingKind,
  type Command,
  createMatch,
  getMatchStatus,
  getPlayerView,
  issueCommand,
  type Match,
  OPPONENT,
  TICKS_PER_SECOND,
} from "../sim";
import { addTestUnit, removeTestBuilding, setTestCredits } from "../sim/testing/setup";
import { BUILDING_STATS } from "../sim/tuning";
import { createOpponent, type Opponent, THINK_EVERY_TICKS } from "./opponent";
import { base as stagedBase, BUILD_ORDER_DONE, play as stagedPlay, PLENTY, SECONDS } from "./testing/stage";

// The Opponent keeping itself in power, through its own seam (its Player view
// in, Commands out) and by whole Matches. Staged, it plays Player 0 on
// openMap(40, 40): HQ on (0..2, 0..2), which supplies 50, and a Refinery on
// (4..6, 0..1), which draws 30.

const SITES = [
  { x: 10, y: 0 },
  { x: 14, y: 0 },
  { x: 0, y: 10 },
  { x: 10, y: 10 },
  { x: 0, y: 14 },
  { x: 4, y: 14 },
];

/** Player 0's base with these Buildings added and Credits to spare; no Power Plant but those listed. */
function base(extra: readonly BuildingKind[]): Match {
  const match = stagedBase(extra, SITES, undefined, []);
  setTestCredits(match, 0, PLENTY);
  return match;
}

const power = (match: Match) => getPlayerView(match, 0).power;
const started = (commands: readonly Command[]) => commands.flatMap((c) => (c.type === "startBuilding" ? [c.kind] : []));

/** Plays Player 0 as the Opponent and returns every Command it gave; every one of them must be accepted. */
function play(match: Match, opponent: Opponent, ticks: number): Command[] {
  return stagedPlay(match, opponent, ticks).map((g) => g.command);
}

describe("Computer Opponent keeping itself in power", () => {
  it("starts with a Barracks, which its HQ alone still supplies", () => {
    const match = base([]);
    expect(started(play(match, createOpponent(0, 1), 1))).toEqual(["barracks"]);
  });

  it("builds a Power Plant before the Building that would leave it short", () => {
    // Level at 50 with its Barracks: the second Refinery its build order wants next would make its draw 80.
    const match = base(["barracks"]);
    expect(power(match)).toEqual({ supply: 50, draw: 50, short: false });
    const given = play(match, createOpponent(0, 1), 90 * SECONDS);
    expect(started(given).slice(0, 2)).toEqual(["powerPlant", "refinery"]);
  });

  it("goes straight on with the Building it wants when its supply covers it", () => {
    const match = base(["barracks", "powerPlant"]);
    expect(started(play(match, createOpponent(0, 1), 1))).toEqual(["refinery"]);
  });

  it("builds a Power Plant before anything else when it is short, as after losing one", () => {
    const match = base([...BUILD_ORDER_DONE, "powerPlant"]);
    expect(power(match)).toEqual({ supply: 150, draw: 140, short: false });
    const plant = getPlayerView(match, 0).buildings.find((b) => b.owner === 0 && b.kind === "powerPlant")!;
    removeTestBuilding(match, plant.id);
    expect(power(match).short).toBe(true);
    const given = play(match, createOpponent(0, 1), 60 * SECONDS);
    expect(started(given)[0]).toBe("powerPlant");
    expect(power(match).short).toBe(false);
  });

  /**
   * Everything the Opponent ever builds but the Power Plants for it: three Barracks, two Refineries, a Vehicle
   * Factory, a Hospital and six Turrets draw 300, against the 250 its HQ and two Power Plants supply.
   */
  function shortWithNothingElseToBuild(credits: number): Match {
    const all: BuildingKind[] = [...BUILD_ORDER_DONE, "barracks", "barracks", "hospital"];
    for (let i = 1; i < OPPONENT.mostTurrets; i++) all.push("turret");
    const sites = Array.from({ length: all.length + 2 }, (_, i) => ({ x: 10 + 4 * (i % 6), y: 4 * Math.floor(i / 6) }));
    const match = stagedBase([...all, "powerPlant", "powerPlant"], sites, undefined, []);
    setTestCredits(match, 0, credits);
    expect(power(match)).toEqual({ supply: 250, draw: 300, short: true });
    return match;
  }

  it("builds one even when it wants no other Building, and no more than it needs", () => {
    const match = shortWithNothingElseToBuild(PLENTY);
    const given = play(match, createOpponent(0, 1), 120 * SECONDS);
    expect(started(given)).toEqual(["powerPlant"]);
    expect(power(match)).toEqual({ supply: 350, draw: 300, short: false });
  });

  it("holds back the Credits for the Power Plant it needs, so training does not spend them", () => {
    // One Credit short of the Power Plant, and as many Harvesters as it wants, so only army is left to spend on.
    const match = shortWithNothingElseToBuild(BUILDING_STATS.powerPlant.cost - 1);
    for (let i = 0; i < 3; i++) addTestUnit(match, 0, "harvester", { x: 2 + i, y: 30 });
    const commands = play(match, createOpponent(0, 1), 1);
    expect(commands.filter((c) => c.type === "startBuilding" || c.type === "train")).toEqual([]);
  });

  it("holds nothing back once its HQ is lost: short for good, it trains with what it has", () => {
    // The Barracks alone draws more than nothing supplies, and no HQ is left to build the Power Plant.
    const match = base(["barracks"]);
    const hq = getPlayerView(match, 0).buildings.find((b) => b.owner === 0 && b.kind === "hq")!;
    removeTestBuilding(match, hq.id);
    expect(power(match).short).toBe(true);
    for (let i = 0; i < 3; i++) addTestUnit(match, 0, "harvester", { x: 2 + i, y: 30 });
    setTestCredits(match, 0, BUILDING_STATS.powerPlant.cost - 1);
    const commands = play(match, createOpponent(0, 1), 1);
    expect(commands.filter((c) => c.type === "startBuilding")).toEqual([]);
    expect(commands.some((c) => c.type === "train")).toBe(true);
  });
});

describe("Computer Opponent's power over a whole Match on Riverford", () => {
  const MINUTES = 60 * TICKS_PER_SECOND;

  it("is never short of power against a passive Player, and its first wave sets off on the Tick waves may", () => {
    const match = createMatch(RIVERFORD, 7);
    const opponent = createOpponent(1, 7);
    const shortAt: number[] = [];
    const rejected: string[] = [];
    let firstWave: number | null = null;
    let plants = 0;
    for (let t = 0; t < 20 * MINUTES && getMatchStatus(match).state === "running"; t++) {
      if (t % THINK_EVERY_TICKS === 0) {
        const view = getPlayerView(match, 1);
        for (const command of opponent.think(view)) {
          if (!issueCommand(match, 1, command).ok) rejected.push(`${view.tick} ${JSON.stringify(command)}`);
          // A wave is several Units sent together by Attack-move; the scout goes alone on a plain move.
          if (firstWave === null && command.type === "attackMove" && command.unitIds.length >= 3) firstWave = view.tick;
          if (command.type === "startBuilding" && command.kind === "powerPlant") plants++;
        }
      }
      advanceTick(match);
      if (getPlayerView(match, 1).power.short) shortAt.push(t);
    }
    expect(shortAt).toEqual([]);
    expect(rejected).toEqual([]);
    expect(plants).toBeGreaterThan(0);
    // As on main before power: 5400, the first Tick a wave may leave.
    expect(firstWave).toBe(5400);
    expect(firstWave).toBe(OPPONENT.firstWaveTick);
    expect(getMatchStatus(match)).toEqual({ state: "victory", winner: 1 });
  }, 60_000);

  it("two Opponents are short only while they cannot pay for a Power Plant or have no HQ, and one wins inside thirty minutes", () => {
    const match = createMatch(RIVERFORD, 3);
    const seats = [
      { player: 0 as const, opponent: createOpponent(0, 11), firstWave: null as number | null },
      { player: 1 as const, opponent: createOpponent(1, 12), firstWave: null as number | null },
    ];
    const cost = BUILDING_STATS.powerPlant.cost;
    /** Thinks at which a Player was short, had an HQ free to build and the Credits for a Power Plant, and started none. */
    const idleWhileShort: string[] = [];
    /** Commands either Opponent gave that were not accepted: none, as each builds and trains only what is not locked. */
    const rejected: string[] = [];
    for (let t = 0; t < 30 * MINUTES && getMatchStatus(match).state === "running"; t++) {
      if (t % THINK_EVERY_TICKS === 0) {
        for (const seat of seats) {
          const view = getPlayerView(match, seat.player);
          const commands = seat.opponent.think(view);
          for (const command of commands) {
            const result = issueCommand(match, seat.player, command);
            if (!result.ok) rejected.push(`Player ${seat.player} at ${view.tick} ${JSON.stringify(command)}: ${result.reason}`);
            if (seat.firstWave === null && command.type === "attackMove" && command.unitIds.length >= 3) seat.firstWave = view.tick;
          }
          const hasHq = view.buildings.some((b) => b.owner === seat.player && b.kind === "hq");
          const startsPlant = commands.some((c) => c.type === "startBuilding" && c.kind === "powerPlant");
          if (view.power.short && hasHq && !view.production && view.credits >= cost && !startsPlant) {
            idleWhileShort.push(`Player ${seat.player} at ${view.tick}`);
          }
        }
      }
      advanceTick(match);
    }
    expect(idleWhileShort).toEqual([]);
    expect(rejected).toEqual([]);
    expect(seats.map((s) => s.firstWave)).toEqual([5400, 5400]);
    expect(getMatchStatus(match).state).toBe("victory");
  }, 120_000);
});
