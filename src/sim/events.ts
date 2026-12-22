import type { MatchState } from "./state";
import type { PlayerId } from "./types";

// One-Tick events: what a Command or a Tick did that drawing and sound show
// once and the Match itself no longer holds (a Unit that got into a Troop
// Carrier, a Building sold, a placement that was blocked). The Match keeps
// each until one Tick has run after it, so it is in exactly one Tick's views,
// and each kind is shown to a Player by the same rule with its own test of
// what that Player sees.

/** What every one-Tick event carries, whatever else it tells. */
export interface OneTickEvent {
  /** The Player whose Unit or Building it happened to, who is always shown it. */
  readonly owner: PlayerId;
  /** The Tick it happened in. */
  readonly tick: number;
}

function notYetShown<T extends OneTickEvent>(events: T[], tick: number): T[] {
  // The same list back when nothing goes, which is nearly every Tick.
  return events.some((e) => e.tick < tick) ? events.filter((e) => e.tick >= tick) : events;
}

/**
 * Per-Tick system, first of all: drops what the last Tick's views have shown.
 * What a Command did since that Tick is of this one and stays, which is why
 * the lists are not simply emptied as the shots are.
 */
export function forgetShownEvents(m: MatchState): void {
  m.passengerEvents = notYetShown(m.passengerEvents, m.tick);
  m.sales = notYetShown(m.sales, m.tick);
  m.blockedPlacements = notYetShown(m.blockedPlacements, m.tick);
}

/** The events a Player is shown, as copies: its own always, the other Player's only those `seen` allows. */
export function eventsShownTo<T extends OneTickEvent>(events: readonly T[], player: PlayerId, seen: (event: T) => boolean): T[] {
  return events.filter((e) => e.owner === player || seen(e)).map((e) => ({ ...e }));
}
