import type { MatchState } from "./state";
import { powerDraw, powerSupply } from "./tuning";
import type { PlayerId } from "./types";

// Power: what a Player's Buildings supply and draw. It is worked out from the
// Buildings standing each time it is asked for and never stored, so a
// Building placed, destroyed or otherwise gone counts from that moment and
// nothing can fall out of step with the Map.

/** A Player's power as that Player sees it. */
export interface PowerView {
  readonly supply: number;
  readonly draw: number;
  /** Short of power: drawing more than is supplied. Level is not short. */
  readonly short: boolean;
}

export function powerView(m: MatchState, player: PlayerId): PowerView {
  let supply = 0;
  let draw = 0;
  for (const b of m.buildings.values()) {
    if (b.owner !== player) continue;
    supply += powerSupply(b.kind);
    draw += powerDraw(b.kind);
  }
  return { supply, draw, short: draw > supply };
}
