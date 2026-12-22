import type { PlayerId, Vec } from "../../sim";
import { isRocket } from "../art/effectArt";
import type { PresentationEvent } from "../presentation";
import type { AlertEvent } from "./alertQueue";
import type { SoundName } from "./recipes";

// What the person hears for each presentation event: sound effects, a spoken
// alert, both or neither. The one place that maps events to sound, and pure,
// so the mapping is unit tested; main.ts only passes the results on. The
// events come from the Player view alone, so nothing under Fog of War is
// heard.

export interface SoundCue {
  readonly name: SoundName;
  /** Where on the Map it sounds from. Left out for interface sounds, heard in full wherever the view is. */
  readonly at?: Vec;
}

const NO_SOUND: readonly SoundCue[] = [];

/** The sound effects an event makes, in the order they are heard; none for an event that is only an alert. */
export function soundsForEvent(event: PresentationEvent): readonly SoundCue[] {
  switch (event.kind) {
    case "shotFired": {
      // Each gun's sound is named after it.
      const shot: SoundCue = { name: event.weapon, at: event.from };
      // A round crosses the screen in a blink, so the impact is cued with the shot; the impact's own cap keeps a volley from piling up.
      // A rocket lands with its own sound, which holds back until the rocket is there.
      const hit: SoundName = isRocket(event.weapon) ? "rocketHit" : "impact";
      return event.landsInSight ? [shot, { name: hit, at: event.to }] : [shot];
    }
    case "impact":
      return [{ name: "impact", at: event.at }];
    case "unitDied":
      return [{ name: event.vehicle ? "smallExplosion" : "unitDeath", at: event.at }];
    case "unitBoarded":
      return [{ name: "board", at: event.at }];
    case "unitUnloaded":
      return [{ name: "unload", at: event.at }];
    // The two sounds are named after the work. Their recipes space them out, so work on every Tick is not a drone.
    case "tended":
      return [{ name: event.work, at: event.at }];
    case "buildingDestroyed":
      return [{ name: "largeExplosion", at: event.at }];
    case "buildingSold":
      return [{ name: "sell", at: event.at }];
    case "buildingPlaced":
      return [{ name: "buildingPlaced", at: event.at }];
    // The person playing needs to hear these while looking elsewhere, so they have no position.
    case "buildingReady":
      return [{ name: "buildingReady" }];
    case "unitTrained":
      return [{ name: "unitTrained" }];
    // The alerts channel says it; an effect on top would only be noise.
    case "underAttack":
    case "powerShort":
      return NO_SOUND;
  }
}

/**
 * The alert an event raises for the person playing as `me`, or null. Only
 * their own things are worth saying aloud: the other Player's losses show on
 * the Map. Credits short, Victory and defeat are raised where they happen
 * (main.ts), not from events. Raise as often as events come; the alerts'
 * quiet times do the thinning.
 */
export function alertForEvent(event: PresentationEvent, me: PlayerId): AlertEvent | null {
  switch (event.kind) {
    case "buildingReady":
      return { kind: "buildingReady" };
    case "unitTrained":
      return { kind: "unitTrained" };
    case "underAttack":
      // The words are "Your buildings are taking fire", so a Unit hit out on the Map does not raise them; its loss, if it comes to that, is told as "A unit has fallen".
      return event.nearOwnBuildings ? { kind: "buildingsUnderAttack" } : null;
    case "unitDied":
      return event.owner === me ? { kind: "unitFallen" } : null;
    case "buildingDestroyed":
      return event.owner === me ? { kind: "buildingLost" } : null;
    // Only ever the Player's own: a view carries nobody else's power.
    case "powerShort":
      return { kind: "powerShort" };
    case "shotFired":
    case "impact":
    case "buildingPlaced":
    // The Player who sold it knows; "A building was lost" would be wrong.
    case "buildingSold":
    case "unitBoarded":
    case "unitUnloaded":
    case "tended":
      return null;
  }
}
