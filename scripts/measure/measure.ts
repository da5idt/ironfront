// Plays every whole Match on Riverford that a test under src/opponent pins to a
// Tick or a count, on the current tree, and prints the Tick each wave sets off,
// the army sizes at that Tick, and the Tick and result at the end. Run it with
// `npm run measure` when such a pin moves, before and after the change.
//
// The Matches, their seeds and the loop that plays them are the tests' own
// (src/opponent/testing/stage.ts), so this cannot drift from what the tests
// play. What is watched is written here: a wave is told apart the way
// src/opponent/supportMatch.test.ts does it, and an army is counted the way
// src/opponent/arsenal.test.ts does it. Not run in CI, and no sweep over settings.
import { BUILD_ORDER, MIXED_IN } from "../../src/opponent/economy";
import { THINK_EVERY_TICKS } from "../../src/opponent/opponent";
import {
  MINUTES,
  type OpponentPlaying,
  playOpponents,
  RIVERFORD_PASSIVE,
  RIVERFORD_TWO_OPPONENTS,
  riverfordAgainstPassive,
  riverfordWithTwoOpponents,
} from "../../src/opponent/testing/stage";
import {
  type BuildingKind,
  getMatchStatus,
  getPlayerView,
  isTroopCarrier,
  type Match,
  OPPONENT,
  type PlayerId,
  type PlayerView,
  TICKS_PER_SECOND,
  type UnitKind,
} from "../../src/sim";

const NO_ARSENAL = { tank: 0, rocketGunner: 0 };
const PLAYERS: readonly PlayerId[] = [0, 1];

/** The kinds that make up the Opponent's army: what it trains to fight and sends in its waves. */
const ARMY: readonly UnitKind[] = ["rifleman", "raider", ...MIXED_IN.map(({ kind }) => kind)];

/** Longest from a wave's first Command to its last Unit setting off: the time allowed for boarding, and a think. */
const SETTING_OFF = OPPONENT.boardTicks + 2 * THINK_EVERY_TICKS;

interface Staged {
  readonly match: Match;
  readonly opponents: readonly OpponentPlaying[];
}

interface Measured {
  readonly name: string;
  /** The tests that pin this Match, for whoever reads the numbers. */
  readonly pinnedBy: string;
  readonly stage: () => Staged;
  readonly minutes: number;
}

const passive = `Match seed ${RIVERFORD_PASSIVE.matchSeed}, Opponent seed ${RIVERFORD_PASSIVE.opponentSeed}`;
const two = `Match seed ${RIVERFORD_TWO_OPPONENTS.matchSeed}, Opponent seeds ${RIVERFORD_TWO_OPPONENTS.opponentSeeds.join(" and ")}`;

const MATCHES: readonly Measured[] = [
  {
    name: `Riverford, one Opponent as Player 1 against a passive Player (${passive}), the tuning file's Arsenal`,
    pinnedBy: "arsenal, carrier, power and prerequisites tests",
    stage: () => riverfordAgainstPassive(),
    minutes: 20,
  },
  {
    name: `Riverford, one Opponent as Player 1 against a passive Player (${passive}), both Arsenal shares at 0`,
    pinnedBy: "arsenal test",
    stage: () => riverfordAgainstPassive(NO_ARSENAL),
    minutes: 20,
  },
  {
    name: `Riverford, two Opponents (${two}), the tuning file's Arsenal`,
    pinnedBy: "arsenal, carrier, opponent, power and supportMatch tests",
    stage: () => riverfordWithTwoOpponents(),
    minutes: 30,
  },
  {
    name: `Riverford, two Opponents (${two}), both Arsenal shares at 0`,
    pinnedBy: "arsenal test",
    stage: () => riverfordWithTwoOpponents(NO_ARSENAL),
    minutes: 30,
  },
];

interface Wave {
  readonly tick: number;
  /** The Units told to Board or to set off by Attack-move, each with its kind. */
  readonly units: Map<number, UnitKind>;
  /** Each Player's army at the wave's first Command. */
  readonly armies: readonly string[];
}

interface Seen {
  readonly waves: Wave[];
  /** The Tick of the first Command that started each kind of Building. */
  readonly firstStart: Map<BuildingKind, number>;
  buildOrderStood: number | null;
  rejected: number;
}

const clock = (tick: number): string => {
  const seconds = Math.floor(tick / TICKS_PER_SECOND);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};
const at = (tick: number): string => `Tick ${tick} (${clock(tick)})`;

/** "6: 5 rifleman, 1 raider", in the order of `ARMY` and then of any other kind. */
function counted(kinds: readonly UnitKind[]): string {
  if (kinds.length === 0) return "0";
  const order = [...ARMY, ...kinds.filter((kind) => !ARMY.includes(kind))];
  const parts = [...new Set(order)].flatMap((kind) => {
    const n = kinds.filter((k) => k === kind).length;
    return n > 0 ? [`${n} ${kind}`] : [];
  });
  return `${kinds.length}: ${parts.join(", ")}`;
}

/** The kind of each of the Player's own Units, those inside its Troop Carriers too. */
function ownKinds(view: PlayerView, player: PlayerId): Map<number, UnitKind> {
  const kinds = new Map<number, UnitKind>();
  for (const u of view.units) {
    if (u.owner !== player) continue;
    kinds.set(u.id, u.kind);
    for (const p of u.passengers ?? []) kinds.set(p.id, p.kind);
  }
  return kinds;
}

/** The Player's army as its own view shows it, those inside its Troop Carriers too. */
function army(match: Match, player: PlayerId): string {
  const kinds = [...ownKinds(getPlayerView(match, player), player).values()].filter((kind) => ARMY.includes(kind));
  return `Player ${player} ${counted(kinds)}`;
}

function measure({ name, pinnedBy, stage, minutes }: Measured): void {
  const { match, opponents } = stage();
  const seen = new Map<PlayerId, Seen>(
    opponents.map(({ player }) => [player, { waves: [], firstStart: new Map(), buildOrderStood: null, rejected: 0 }]),
  );
  let own = new Map<number, UnitKind>();
  let inAWave = new Set<number>();
  const endTick = playOpponents(match, opponents, minutes * MINUTES, {
    beforeThink: (player, view) => {
      const s = seen.get(player)!;
      own = ownKinds(view, player);
      const standing = (kind: BuildingKind) => view.buildings.filter((b) => b.owner === player && b.kind === kind).length;
      if (s.buildOrderStood === null && BUILD_ORDER.every(([kind, total]) => standing(kind) >= total)) {
        s.buildOrderStood = view.tick;
      }
      inAWave = new Set(s.waves.flatMap((w) => [...w.units.keys()]));
    },
    onCommand: (player, view, command, result) => {
      const s = seen.get(player)!;
      if (!result.ok) s.rejected++;
      if (command.type === "startBuilding" && !s.firstStart.has(command.kind)) s.firstStart.set(command.kind, view.tick);
      // Only a wave's Units are told to Board or given an Attack-move, and a Unit's first is its wave
      // setting off. The Troop Carrier is led with the wave but is not one of its fighters.
      if (command.type !== "board" && command.type !== "attackMove") return;
      const fresh = command.unitIds.filter((id) => {
        const kind = own.get(id);
        return kind !== undefined && !inAWave.has(id) && !isTroopCarrier(kind);
      });
      if (fresh.length === 0) return;
      let wave = s.waves.at(-1);
      if (!wave || view.tick - wave.tick > SETTING_OFF) {
        wave = { tick: view.tick, units: new Map(), armies: PLAYERS.map((p) => army(match, p)) };
        s.waves.push(wave);
      }
      for (const id of fresh) wave.units.set(id, own.get(id)!);
    },
  });

  const lines = [`== ${name}, up to ${minutes} minutes ==`, `   pinned by: ${pinnedBy}`];
  for (const [player, s] of seen) {
    lines.push(`Player ${player}`);
    const starts = [...s.firstStart].map(([kind, tick]) => `${kind} ${tick}`).join(", ");
    lines.push(`  first of each Building started at Tick: ${starts || "none"}`);
    lines.push(`  build order stood: ${s.buildOrderStood === null ? "never" : at(s.buildOrderStood)}`);
    lines.push(`  Commands rejected: ${s.rejected}`);
    s.waves.forEach((wave, i) => {
      lines.push(`  wave ${String(i + 1).padStart(2)} sets off ${at(wave.tick)} with ${counted([...wave.units.values()])}`);
      lines.push(`          armies then: ${wave.armies.join("; ")}`);
    });
    if (s.waves.length === 0) lines.push("  no wave set off");
  }
  const status = getMatchStatus(match);
  const result = status.state === "victory" ? `Victory for Player ${status.winner}` : `still ${status.state}`;
  lines.push(`end: ${at(endTick)}, ${result}`, "");
  console.log(lines.join("\n"));
}

console.log(`First wave may set off at ${at(OPPONENT.firstWaveTick)}; ${TICKS_PER_SECOND} Ticks a second.\n`);
for (const measured of MATCHES) measure(measured);
