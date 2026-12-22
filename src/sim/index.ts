// The Simulation's public seam (ADR 0002). Everything outside src/sim goes
// through these exports, and so do tests of the rules. Two exceptions: a pure
// helper module with real logic of its own (pathfinding), whose tests may
// import it directly since it has no Match to drive; and the balance numbers,
// which tests of the rules read from tuning.ts, so the seam carries only the
// numbers something outside src/sim uses.
export { createMatch, issueCommand, advanceTick, getPlayerView, getMatchStatus } from "./match";
export type { MatchOptions, StartOrder } from "./match";
export type { Match } from "./match";
export type { Command, CommandResult } from "./commands";
export type { MapDef, StartDef } from "./mapdef";
export type { MatchStatus } from "./state";
export type { PlayerView, UnitView, BuildingView, MapView, ShotView, TendView, PassengerView, PassengerEventView, SaleView, BlockedPlacementView } from "./view";
export type { Visibility } from "./fog";
export * from "./types";
export { HQ_BUILDS } from "./building";
export type { ProductionView } from "./building";
export type { UnitStats, BuildingStats, WeaponStats, DamageMultipliers } from "./tuning";
export { TEND, tendRate } from "./tuning";
export { SELL } from "./tuning";
export { saleValue, canSell } from "./sell";
export { TROOP_CARRIER, passengerRoom, isTroopCarrier, isInfantry } from "./tuning";
export { UNIT_STATS, BUILDING_STATS, isArmed, ECONOMY, PLACEMENT, TRAINING, OPPONENT, TICKS_PER_SECOND } from "./tuning";
export { createRng, nextFloat, nextInt } from "./rng";
export type { Rng } from "./rng";
export { powerSupply, powerDraw, laidInLines } from "./tuning";
export type { PowerView } from "./power";
export { PREREQUISITES, needsParts } from "./prerequisites";
export type { LockedView } from "./prerequisites";
export { TRAINS } from "./training";
export type { TrainingView } from "./training";
export { canPlaceBuilding, planBuildingLine } from "./placement";
export type { LinePlan, LineCell, LineCellState } from "./placement";
export { buildingTraits } from "./tuning";
export type { BuildingTraits } from "./tuning";
export { findPath } from "./pathfinding";
export type { Grid } from "./pathfinding";
