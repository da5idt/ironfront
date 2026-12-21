import { describe, expect, it } from "vitest";
import { RIVERFORD } from "../game/maps/riverford";
import {
  advanceTick,
  type Command,
  createMatch,
  getMatchStatus,
  getPlayerView,
  issueCommand,
  type Match,
  type MatchStatus,
  OPPONENT,
  type PlayerId,
  type PlayerView,
  TICKS_PER_SECOND,
  UNIT_STATS,
  type UnitKind,
} from "../sim";
import { addTestUnit, removeTestBuilding, setTestCredits, setTestOre } from "../sim/testing/setup";
import { trainCommands } from "./economy";
import { createOpponent, type Opponent, THINK_EVERY_TICKS } from "./opponent";
import { base as stagedBase, BUILD_ORDER_DONE, type Given, opponentPastItsFirstWave, play, PLENTY, SECONDS } from "./testing/stage";

// The Opponent's Tanks and Rocket Gunners: staged bases through its own seam
// (its Player view in, Commands out), and whole Matches on Riverford.

const SITES = [
  { x: 10, y: 0 },
  { x: 14, y: 0 },
  { x: 18, y: 0 },
  { x: 22, y: 0 },
];
/** Player 0's rally point on openMap(40, 40), where its army waits. */
const RALLY = { x: 6, y: 6 };
const NO_ARSENAL = { tank: 0, rocketGunner: 0 };

/** The kinds that make up the Opponent's army: what it trains to fight and sends in its waves. */
const ARMY = ["rifleman", "raider", "tank", "rocketGunner"] as const;
const isArmyKind = (kind: UnitKind): kind is (typeof ARMY)[number] => (ARMY as readonly UnitKind[]).includes(kind);

const trained = (given: readonly Given[], kind: UnitKind): Given[] =>
  given.filter((g) => g.command.type === "train" && g.command.kind === kind);

/** The kind of each of the Player's own Units, those inside its Troop Carriers too. */
function kindsById(view: PlayerView, player: PlayerId): Map<number, UnitKind> {
  const kinds = new Map<number, UnitKind>();
  for (const u of view.units) {
    if (u.owner !== player) continue;
    kinds.set(u.id, u.kind);
    for (const p of u.passengers ?? []) kinds.set(p.id, p.kind);
  }
  return kinds;
}

/** The Player's own army Units, those inside its Troop Carriers too, by kind. */
function armyOf(match: Match, player: PlayerId): Record<(typeof ARMY)[number], number> & { all: number } {
  const counts = { rifleman: 0, raider: 0, tank: 0, rocketGunner: 0, all: 0 };
  for (const kind of kindsById(getPlayerView(match, player), player).values()) {
    if (!isArmyKind(kind)) continue;
    counts[kind]++;
    counts.all++;
  }
  return counts;
}

describe("Computer Opponent training Tanks and Rocket Gunners", () => {
  /** A base with its build order standing, and an Opponent whose first wave has just set off. */
  function pastFirstWave(arsenal?: typeof NO_ARSENAL): { match: Match; opponent: Opponent } {
    const match = stagedBase(BUILD_ORDER_DONE, SITES);
    setTestCredits(match, 0, PLENTY);
    return { match, opponent: opponentPastItsFirstWave(match, arsenal) };
  }
  /** Topped up at each Command, so only its own choice decides what it trains. */
  const withCreditsToSpare = (match: Match) => ({ before: () => setTestCredits(match, 0, PLENTY) });
  /** Short of the least time between waves, so the army trained is all still at home and whole at the end. */
  const BEFORE_THE_NEXT_WAVE = OPPONENT.waveIntervalTicks - 5 * SECONDS;

  it("mixes both into its army at about the shares the tuning file sets, once its first wave has set off", () => {
    const { match, opponent } = pastFirstWave();
    const given = play(match, opponent, BEFORE_THE_NEXT_WAVE, withCreditsToSpare(match));
    expect(trained(given, "tank").length).toBeGreaterThan(0);
    expect(trained(given, "rocketGunner").length).toBeGreaterThan(0);
    const army = armyOf(match, 0);
    expect(army.all).toBeGreaterThanOrEqual(20);
    // Within a Unit or two of its share, which for an army is rarely a whole number. Tanks by the Commands given:
    // they come one at a time from a Vehicle Factory that also has Harvesters to train, and some are still in its queue.
    expect(Math.abs(trained(given, "tank").length - OPPONENT.tankShare * army.all)).toBeLessThanOrEqual(2);
    expect(Math.abs(army.rocketGunner - OPPONENT.rocketGunnerShare * army.all)).toBeLessThanOrEqual(2);
    // Most of it is still Riflemen.
    expect(army.rifleman).toBeGreaterThan(army.all / 2);
  });

  it("trains neither with both shares at 0", () => {
    const { match, opponent } = pastFirstWave(NO_ARSENAL);
    const given = play(match, opponent, BEFORE_THE_NEXT_WAVE, withCreditsToSpare(match));
    expect(trained(given, "tank")).toEqual([]);
    expect(trained(given, "rocketGunner")).toEqual([]);
    expect(trained(given, "rifleman").length).toBeGreaterThan(0);
    expect(trained(given, "raider").length).toBeGreaterThan(0);
  });

  it("trains neither before its first wave has set off, so that wave finds the army it did before", () => {
    const match = stagedBase(BUILD_ORDER_DONE, SITES);
    const given = play(match, createOpponent(0, 1), OPPONENT.firstWaveTick - 10 * SECONDS, withCreditsToSpare(match));
    expect(trained(given, "tank")).toEqual([]);
    expect(trained(given, "rocketGunner")).toEqual([]);
    expect(armyOf(match, 0)).toMatchObject({ all: OPPONENT.mostArmy, tank: 0, rocketGunner: 0 });
  });

  it("stops at its army limit, Tanks and Rocket Gunners counted", () => {
    const { match, opponent } = pastFirstWave();
    let most = 0;
    const given = play(match, opponent, BEFORE_THE_NEXT_WAVE + 60 * SECONDS, {
      before: () => {
        setTestCredits(match, 0, PLENTY);
        most = Math.max(most, armyOf(match, 0).all);
      },
    });
    expect(most).toBe(OPPONENT.mostArmy);
    expect(trained(given, "tank").length).toBeGreaterThan(0);
  });

  it("trains no Rocket Gunner while its Vehicle Factory is gone, goes on with Riflemen, and has no Command rejected", () => {
    const { match, opponent } = pastFirstWave();
    const factory = () => getPlayerView(match, 0).buildings.find((b) => b.owner === 0 && b.kind === "vehicleFactory");
    removeTestBuilding(match, factory()!.id);
    let backAt: number | null = null;
    // `play` holds every Command to be accepted. The HQ starts a new Vehicle Factory at once and takes a while over it.
    const given = play(match, opponent, 120 * SECONDS, {
      before: (command) => {
        setTestCredits(match, 0, PLENTY);
        if (backAt === null && factory()) backAt = getPlayerView(match, 0).tick;
        if (command.type === "train") expect(getPlayerView(match, 0).locked.units[command.kind], command.kind).toBeUndefined();
      },
    });
    expect(backAt).not.toBeNull();
    const whileGone = (kind: UnitKind) => trained(given, kind).filter((g) => g.tick < backAt!);
    expect(whileGone("rocketGunner")).toEqual([]);
    expect(whileGone("rifleman").length).toBeGreaterThan(3);
    expect(trained(given, "rocketGunner").length).toBeGreaterThan(0);
  });
});

describe("Computer Opponent short of a Tank's cost", () => {
  const FIRST_WAVE_OUT = { firstWaveSent: true, nextWaveCovered: false };
  const SHORT_OF_A_TANK = UNIT_STATS.tank.cost - 100;
  /** An Ore Cell in sight of Player 0's base. */
  const ORE = { x: 8, y: 8 };

  /**
   * What it would train with `credits`, on a Map with no Ore but what `ore`
   * puts there. It has the Harvesters it wants, and its HQ is busy, so
   * nothing is held back for a Harvester or a Building.
   */
  function wouldTrain(credits: number, ore: number): UnitKind[] {
    const match = stagedBase(BUILD_ORDER_DONE, SITES);
    for (let i = 0; i < 3; i++) addTestUnit(match, 0, "harvester", { x: 4 + i, y: 10 });
    setTestCredits(match, 0, PLENTY);
    expect(issueCommand(match, 0, { type: "startBuilding", kind: "turret" })).toEqual({ ok: true });
    setTestOre(match, ORE, ore);
    setTestCredits(match, 0, credits);
    advanceTick(match);
    const view = getPlayerView(match, 0);
    expect(view.map.ore.some((amount) => amount > 0)).toBe(ore > 0);
    return trainCommands(view, FIRST_WAVE_OUT).flatMap((c) => (c.type === "train" ? [c.kind] : []));
  }

  it("saves for the Tank while it knows of Ore", () => {
    expect(wouldTrain(SHORT_OF_A_TANK, 500)).toEqual([]);
  });

  it("goes on with the Units it can pay for once it knows of no Ore and carries none, as no more Credits are to come", () => {
    const kinds = wouldTrain(SHORT_OF_A_TANK, 0);
    expect(kinds).not.toContain("tank");
    expect(kinds).toContain("rocketGunner");
    expect(kinds).toContain("raider");
  });

  it("still trains the Tank it can pay for outright with no Ore known", () => {
    expect(wouldTrain(UNIT_STATS.tank.cost, 0)).toEqual(["tank"]);
  });
});

describe("Computer Opponent's wave with Tanks and Rocket Gunners at home", () => {
  const WAVE_SETS_OFF = OPPONENT.firstWaveTick + 60 * SECONDS;
  const ownRiflemen = (match: Match): number[] =>
    getPlayerView(match, 0)
      .units.filter((u) => u.owner === 0 && u.kind === "rifleman")
      .map((u) => u.id);
  const row = (match: Match, kind: UnitKind, n: number, y: number): number[] =>
    Array.from({ length: n }, (_, i) => addTestUnit(match, 0, kind, { x: RALLY.x - 2 + i, y: RALLY.y + y }));
  const firstWave = (given: readonly Given[]) => given.flatMap((g) => (g.command.type === "attackMove" ? [g.command] : []))[0]!;
  const setsOff = { done: (soFar: readonly Given[]) => soFar.some((g) => g.command.type === "attackMove") };

  /** Eight Riflemen at home, the two it starts with and six more, and younger than all of them a Tank and three Rocket Gunners. */
  function staged(): { match: Match; riflemen: number[]; tank: number; gunners: number[] } {
    const match = stagedBase(BUILD_ORDER_DONE, SITES);
    const riflemen = [...ownRiflemen(match), ...row(match, "rifleman", 6, 1)];
    const [tank] = row(match, "tank", 1, 3);
    return { match, riflemen, tank: tank!, gunners: row(match, "rocketGunner", 3, 2) };
  }

  it("takes its share of them along by Attack-move, though they are the youngest, and fills up with the oldest of the rest", () => {
    const { match, riflemen, tank, gunners } = staged();
    const given = play(match, createOpponent(0, 1, { tank: 0.15, rocketGunner: 0.2 }), WAVE_SETS_OFF, setsOff);
    // Six Units: 0.15 of six is one Tank and 0.2 of six two Rocket Gunners, each rounded up, and three Riflemen.
    expect(firstWave(given).unitIds).toEqual([...riflemen.slice(0, 3), tank, ...gunners.slice(0, 2)]);
  });

  it("sends the six oldest, as before, with both shares at 0", () => {
    const { match, riflemen } = staged();
    const given = play(match, createOpponent(0, 1, NO_ARSENAL), WAVE_SETS_OFF, setsOff);
    expect(firstWave(given).unitIds).toEqual(riflemen.slice(0, 6));
  });

  it("has the wave's Rocket Gunners Board its Troop Carrier beside the Riflemen, as the Infantry they are", () => {
    const match = stagedBase(BUILD_ORDER_DONE, SITES);
    const riflemen = ownRiflemen(match);
    // With the two Riflemen it starts with, the six oldest of its army: the first wave, whatever its shares.
    const gunners = row(match, "rocketGunner", 3, 1);
    const [tank] = row(match, "tank", 1, 3);
    row(match, "rifleman", 2, 2);
    const carrier = addTestUnit(match, 0, "troopCarrier", { x: 12, y: 12 });
    const given = play(match, createOpponent(0, 1), WAVE_SETS_OFF, setsOff);
    const boards = given.flatMap((g) => (g.command.type === "board" ? [g.command] : []));
    // Five seats: every one of the wave on foot, and not the Tank.
    expect(boards).toEqual([{ type: "board", unitIds: [...riflemen, ...gunners], targetId: carrier }]);
    const aboard = getPlayerView(match, 0).units.find((u) => u.id === carrier)!.passengers!;
    expect(aboard.filter((p) => p.kind === "rocketGunner").map((p) => p.id)).toEqual(gunners);
    expect(firstWave(given).unitIds).toEqual([tank]);
  });
});

const MINUTES = 60 * TICKS_PER_SECOND;

interface Seat {
  readonly player: PlayerId;
  readonly opponent: Opponent;
}

/** A group of several Units sent on by one Attack-move: a wave setting off, or being led on. */
interface WaveSeen {
  readonly player: PlayerId;
  readonly tick: number;
  readonly kinds: readonly UnitKind[];
}

interface Played {
  readonly status: MatchStatus;
  readonly endTick: number;
  readonly rejected: readonly string[];
  readonly waves: readonly WaveSeen[];
  /** The Tick at which each Player was first seen with a Vehicle Factory standing. */
  readonly factoryStoodAt: ReadonlyMap<PlayerId, number>;
}

/** Plays a Match on Riverford the way the client does, and keeps what the Opponents were seen to do. */
function playRiverford(seed: number, seats: readonly Seat[], ticks: number): Played {
  const match = createMatch(RIVERFORD, seed);
  const rejected: string[] = [];
  const waves: WaveSeen[] = [];
  const factoryStoodAt = new Map<PlayerId, number>();
  let tick = 0;
  for (; tick < ticks && getMatchStatus(match).state === "running"; tick++) {
    if (tick % THINK_EVERY_TICKS === 0) {
      for (const { player, opponent } of seats) {
        const view = getPlayerView(match, player);
        if (!factoryStoodAt.has(player) && view.buildings.some((b) => b.owner === player && b.kind === "vehicleFactory")) {
          factoryStoodAt.set(player, view.tick);
        }
        const kinds = kindsById(view, player);
        for (const command of opponent.think(view)) {
          const result = issueCommand(match, player, command);
          if (!result.ok) rejected.push(`${view.tick} ${JSON.stringify(command)}: ${result.reason}`);
          if (isSeveralSentOn(command)) waves.push({ player, tick: view.tick, kinds: command.unitIds.map((id) => kinds.get(id)!) });
        }
      }
    }
    advanceTick(match);
  }
  return { status: getMatchStatus(match), endTick: tick, rejected, waves, factoryStoodAt };
}

/** The only Unit sent out alone by Attack-move is a wave's Troop Carrier; the scout goes on a plain move. */
function isSeveralSentOn(command: Command): command is Extract<Command, { type: "attackMove" }> {
  return command.type === "attackMove" && command.unitIds.length >= 3;
}

describe("Computer Opponent with Tanks and Rocket Gunners over whole Matches on Riverford", () => {
  const twoOpponents = (arsenal?: typeof NO_ARSENAL): Seat[] => [
    { player: 0, opponent: createOpponent(0, 11, arsenal) },
    { player: 1, opponent: createOpponent(1, 12, arsenal) },
  ];

  it("sends a first wave no smaller and no later than before, against a passive Player it then beats", () => {
    const played = playRiverford(7, [{ player: 1, opponent: createOpponent(1, 7) }], 20 * MINUTES);
    expect(played.rejected).toEqual([]);
    const first = played.waves[0]!;
    expect(first.tick).toBe(OPPONENT.firstWaveTick);
    expect(first.kinds.length).toBeGreaterThanOrEqual(OPPONENT.firstWave);
    expect(played.status).toEqual({ state: "victory", winner: 1 });
  }, 60_000);

  it("brings a Tank and a Rocket Gunner in a wave once it has had a Vehicle Factory for a few minutes", () => {
    const played = playRiverford(3, twoOpponents(), 30 * MINUTES);
    expect(played.rejected).toEqual([]);
    // Still a Victory inside the half hour the two-Opponent Match is held to.
    expect(played.status.state).toBe("victory");
    for (const player of [0, 1] as const) {
      const own = played.waves.filter((w) => w.player === player);
      // Each one's first wave is as early and as large as it was.
      expect(own[0]!.tick, `Player ${player}`).toBe(OPPONENT.firstWaveTick);
      expect(own[0]!.kinds.length, `Player ${player}`).toBeGreaterThanOrEqual(OPPONENT.firstWave);
      const later = own.filter((w) => w.tick >= played.factoryStoodAt.get(player)! + 3 * MINUTES);
      const mixed = later.filter((w) => w.kinds.includes("tank") && w.kinds.includes("rocketGunner"));
      expect(mixed.length, `Player ${player}, of its ${later.length} later waves`).toBeGreaterThan(0);
    }
  }, 60_000);

  it("plays as it did before with both shares at 0: no Tank, no Rocket Gunner, and each Match ends on the same Tick", () => {
    const passive = playRiverford(7, [{ player: 1, opponent: createOpponent(1, 7, NO_ARSENAL) }], 20 * MINUTES);
    const two = playRiverford(3, twoOpponents(NO_ARSENAL), 30 * MINUTES);
    for (const played of [passive, two]) {
      expect(played.rejected).toEqual([]);
      expect(played.waves.flatMap((w) => w.kinds).filter((kind) => kind === "tank" || kind === "rocketGunner")).toEqual([]);
    }
    // The Ticks these two Matches ended on before the Opponent knew of Tanks and Rocket Gunners (the branch of #101 at
    // 3ac153d, measured there): a Match is replayed exactly from its seeds, so one Command more or less,
    // anywhere in it, would move them.
    expect(passive.status).toEqual({ state: "victory", winner: 1 });
    expect(passive.endTick).toBe(7534);
    expect(two.status).toEqual({ state: "victory", winner: 0 });
    expect(two.endTick).toBe(23438);
  }, 60_000);
});
