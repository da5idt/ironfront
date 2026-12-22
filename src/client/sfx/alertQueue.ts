import type { MatchStatus, PlayerId } from "../../sim";

// Which alerts get said, and when: the words for each event, a quiet time per
// alert so none nags, and a queue so one never talks over another and the
// urgent ones are not kept waiting. Pure, with
// the time passed in, so all of it is unit tested; alerts.ts does the saying.

export const ALERT_KINDS = [
  "buildingReady",
  "unitTrained",
  "creditsShort",
  "buildingsUnderAttack",
  "unitFallen",
  "buildingLost",
  "powerShort",
  "victory",
  "defeat",
] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];

/** Something the person should hear about. Extra fields on a wider event are ignored. */
export type AlertEvent = { readonly [K in AlertKind]: { readonly kind: K } }[AlertKind];

/** Worded by us on purpose, so that no line is one a person knows from another game (ADR 0003). */
const ALERT_WORDS: Record<AlertKind, string> = {
  buildingReady: "Building finished",
  unitTrained: "Unit trained",
  creditsShort: "Not enough Credits",
  buildingsUnderAttack: "Your buildings are taking fire",
  unitFallen: "A unit has fallen",
  buildingLost: "A building was destroyed",
  powerShort: "You are short of power",
  victory: "Victory",
  defeat: "Defeat",
};

/** The words spoken, and shown when there is no voice. */
export function alertText(event: AlertEvent): string {
  return ALERT_WORDS[event.kind];
}

/** The alert for a Match that ended between two looks at its status, as `me` hears it; null when it did not end just then. */
export function matchEndAlert(before: MatchStatus, after: MatchStatus, me: PlayerId): AlertEvent | null {
  if (before.state !== "running" || after.state !== "victory") return null;
  return { kind: after.winner === me ? "victory" : "defeat" };
}

/**
 * Seconds after an alert was said before it may be said again. A fight
 * raises the battle ones many times a second; the rest only guard against a
 * double report or a hammered button. Victory and defeat end the Match, so
 * they have none.
 */
export const ALERT_QUIET_S: Record<AlertKind, number> = {
  buildingReady: 2,
  unitTrained: 3,
  creditsShort: 5,
  buildingsUnderAttack: 20,
  unitFallen: 8,
  buildingLost: 5,
  powerShort: 5,
  victory: 0,
  defeat: 0,
};

/** An alert about the moment that has waited this long is old news and is dropped unsaid. */
export const ALERT_STALE_AFTER_S = 4;

const endsMatch = (kind: AlertKind): boolean => kind === "victory" || kind === "defeat";

/**
 * Alerts about a fight going on: said before the others, as an attack does
 * not wait, and dropped when stale, as the fight has moved on (and if it has
 * not, the alert is raised again).
 */
const isBattle = (kind: AlertKind): boolean => kind === "buildingsUnderAttack" || kind === "unitFallen" || kind === "buildingLost";

/**
 * Whether an alert is still worth saying however late. A Building or Unit
 * that is ready stays ready, and the Match stays over; nothing will raise
 * them a second time. Short of power is raised on the change alone, so it
 * is kept as well: dropped, it would never be heard while the Player stays short. The battle alerts and "Not enough Credits" are about
 * the moment.
 */
const keeps = (kind: AlertKind): boolean =>
  endsMatch(kind) || kind === "buildingReady" || kind === "unitTrained" || kind === "powerShort";

interface Waiting {
  readonly kind: AlertKind;
  readonly raisedAt: number;
}

const isStale = (a: Waiting, now: number): boolean => !keeps(a.kind) && now - a.raisedAt > ALERT_STALE_AFTER_S;

export interface AlertQueue {
  /** Raised and not yet said, oldest first; never two of a kind, so it cannot outgrow the list of kinds. */
  readonly waiting: readonly Waiting[];
  /** When each alert was last handed out to be said, for its quiet time. One dropped unsaid leaves no mark here. */
  readonly lastSaid: Readonly<Partial<Record<AlertKind, number>>>;
  /** True once Victory or defeat was raised: the Match is over, and nothing more is taken until a fresh queue. */
  readonly matchOver: boolean;
}

/** The queue a Match starts with. */
export const EMPTY_ALERTS: AlertQueue = { waiting: [], lastSaid: {}, matchOver: false };

/**
 * Notes an event at `now` (seconds on any clock that only runs forward). It
 * is ignored while the same alert is inside its quiet time or already waiting,
 * and once the Match is over: the last Building's fall is reported in the
 * very Tick of the defeat it causes, and would otherwise be said after it.
 */
export function raiseAlert(queue: AlertQueue, event: AlertEvent, now: number): AlertQueue {
  const { kind } = event;
  if (queue.matchOver) return queue;
  const raised = { kind, raisedAt: now };
  // The Match is over: whatever was waiting to be said about it no longer matters.
  if (endsMatch(kind)) return { ...queue, waiting: [raised], matchOver: true };
  const last = queue.lastSaid[kind];
  if (last !== undefined && now - last < ALERT_QUIET_S[kind]) return queue;
  // Stale ones go first, or one waiting too long to be said would also keep its fresh successor out.
  const waiting = queue.waiting.filter((a) => !isStale(a, now));
  return { ...queue, waiting: waiting.some((a) => a.kind === kind) ? waiting : [...waiting, raised] };
}

/**
 * The next alert to say, for a speaker that has just fallen silent; null when
 * there is none. Victory or defeat first, then the battle alerts, then the
 * rest, oldest first within each. Taking an alert starts its quiet time.
 */
export function takeAlert(queue: AlertQueue, now: number): { readonly queue: AlertQueue; readonly alert: AlertKind | null } {
  const fresh = queue.waiting.filter((a) => !isStale(a, now));
  const next = fresh.find((a) => endsMatch(a.kind)) ?? fresh.find((a) => isBattle(a.kind)) ?? fresh[0];
  if (!next) return { queue: { ...queue, waiting: fresh }, alert: null };
  return {
    queue: { ...queue, waiting: fresh.filter((a) => a !== next), lastSaid: { ...queue.lastSaid, [next.kind]: now } },
    alert: next.kind,
  };
}
