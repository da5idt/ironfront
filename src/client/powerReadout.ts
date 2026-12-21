import { type BuildingKind, powerDraw, powerSupply, type PowerView } from "../sim";
import { POWER_FINE, POWER_SHORT } from "./palette";

// The side panel's power line and the power mark on a build button. Pure, so
// what they say and when the warning colour shows are unit tested; the
// painters draw from here. Every number comes from the Player's own view or
// the tuning table, so nothing here knows the other Player's power.

/** What the power line shows. */
export interface PowerReadout {
  readonly text: string;
  /** Drawing more than is supplied. */
  readonly short: boolean;
  /** The colour of the text and the bar: the warning colour exactly when short. */
  readonly colour: string;
  /** How much of the bar is filled, 0 to 1: the share of the supply that is drawn. */
  readonly barShare: number;
}

export function powerReadout(power: PowerView): PowerReadout {
  const { supply, draw, short } = power;
  // With nothing supplied any draw at all fills the bar; a share of nothing has no other meaning.
  const share = supply > 0 ? draw / supply : draw > 0 ? 1 : 0;
  return {
    // Said in words as well: the colour must not be the only sign.
    text: `Power ${draw} / ${supply}${short ? " short" : ""}`,
    short,
    colour: short ? POWER_SHORT : POWER_FINE,
    barShare: Math.max(0, Math.min(1, share)),
  };
}

/** The power mark on a build button. */
export interface PowerButtonLabel {
  readonly text: string;
  /** True for a Building that supplies power, false for one that draws it. */
  readonly supplies: boolean;
}

/** What a Building of that kind would add to supply ("+100") or to draw ("-30"); null for one that does neither. */
export function powerButtonLabel(kind: BuildingKind): PowerButtonLabel | null {
  const supply = powerSupply(kind);
  if (supply > 0) return { text: `+${supply}`, supplies: true };
  const draw = powerDraw(kind);
  return draw > 0 ? { text: `-${draw}`, supplies: false } : null;
}
