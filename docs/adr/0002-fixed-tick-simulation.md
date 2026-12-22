# Game rules run in a fixed-tick simulation, separate from drawing

All game rules live in a simulation that advances in fixed Ticks (20 per second) and changes only through Commands. It has no access to the screen, the clock, the mouse or `Math.random` (it uses a seeded random generator), so the same Map, seed and Commands always produce the same Match. Drawing reads the simulation's state and interpolates between Ticks; input turns clicks into Commands. We chose this over updating units in the render loop because it makes every rule testable without a browser, keeps the person playing and the Computer Opponent on exactly the same rules, and leaves replays and multiplayer possible later.

## Consequences

- Tests drive a Match by issuing Commands and advancing Ticks, then assert on what a Player can see. That is the main test seam.
- Nothing in the simulation may read wall-clock time, real randomness or the DOM. Review should treat that as a bug.

## Amendment, 2026-11-16: tests read balance numbers from the tuning file

Tests of the rules still drive a Match through the Simulation's seam (`src/sim/index.ts`), with one exception besides pure helper modules: they read balance numbers from `src/sim/tuning.ts` directly. The seam then exports only the numbers that code outside `src/sim` uses, and does not grow with every number a test wants to name. A test still may not reach past the seam for anything that changes or reads a Match.

## Amendment, 2026-12-22: the seam carries rules the Computer Opponent and the client ask, so neither copies them

The Computer Opponent lives outside `src/sim` and decides from its Player view alone. Where it needs a rule the Simulation already has, it asks that rule through the seam and does not keep a copy that could drift. So the seam exports, beside what drives and reads a Match: `findPath` and its `Grid` (the Opponent's routes over the ground its view shows, by the search Units move by), `buildingTraits` (which kinds count toward Victory, draw fire or are laid in lines), the placement rule (`canPlaceBuilding`, `planBuildingLine`, which the client's preview asks too) and `needsParts` (the words of a locked kind's reason, which a locked button shows). None of them takes a Match: each works on a Player view or on plain values, so nothing behind the seam is reached by them. A new export of this kind is added here.
