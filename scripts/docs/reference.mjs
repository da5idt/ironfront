// Writes public/docs/reference.html: every Unit and Building with its numbers,
// read from the Simulation's own seam, so the page cannot drift from the game.
// The seam is TypeScript, so Vite bundles it for Node first.
// Usage: node scripts/docs/reference.mjs   (after npm ci)
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "vite";
import { ROOT, esc, writePage } from "./page.mjs";

const out = mkdtempSync(join(tmpdir(), "ironfront-sim-"));
let sim;
try {
  await build({
    configFile: false,
    root: ROOT,
    logLevel: "error",
    build: { ssr: resolve(ROOT, "src/sim/index.ts"), outDir: out, emptyOutDir: true, rollupOptions: { output: { format: "es", entryFileNames: "sim.mjs" } } },
  });
  sim = await import(pathToFileURL(join(out, "sim.mjs")).href);
} finally {
  rmSync(out, { recursive: true, force: true });
}
const { UNIT_STATS, BUILDING_STATS, HQ_BUILDS, TRAINS, TICKS_PER_SECOND, ECONOMY, TRAINING, TROOP_CARRIER, PLACEMENT, tendRate, isArmed, passengerRoom, powerSupply, powerDraw } = sim;

const num = (n) => Number(n).toLocaleString("en-US", { maximumFractionDigits: 1 });
const seconds = (ticks) => `${num(ticks / TICKS_PER_SECOND)} s`;
const cell = (text, numeric = false) => `<td${numeric ? ' class="num"' : ""}>${esc(text)}</td>`;
const none = "–";
/** The classes of target a weapon's damage is multiplied for, in column order. */
const TARGET_CLASSES = ["infantry", "vehicle", "building"];
/** A damage multiplier in full: 0.25 must not be rounded to 0.3. */
const times = (n) => `×${Number(n).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
/** Damage, range, damage a second and the three damage multipliers for something armed; dashes for something that is not. */
function weapon(w) {
  if (!isArmed(w)) return [none, none, none, none, none, none];
  return [num(w.damage), num(w.range), num(w.damage / (w.reloadTicks / TICKS_PER_SECOND)), ...TARGET_CLASSES.map((target) => times(w.against[target]))];
}
/** What a Building adds to its Player's power: its supply with a plus, its draw with a minus, a dash for neither. */
const power = (kind) => (powerSupply(kind) > 0 ? `+${num(powerSupply(kind))}` : powerDraw(kind) > 0 ? `-${num(powerDraw(kind))}` : none);
const WEAPON_HEADS = `<th class="num">Damage</th><th class="num">Range</th><th class="num">Damage / s</th><th class="num">vs Infantry</th><th class="num">vs Vehicles</th><th class="num">vs Buildings</th>`;
const trainedAt = (kind) => Object.entries(TRAINS).filter(([, kinds]) => kinds.includes(kind)).map(([b]) => BUILDING_STATS[b].name).join(", ") || none;
const CLASS_NAMES = { infantry: "Infantry", vehicle: "Vehicle" };

function unitNote(kind) {
  const notes = [];
  const helps = [["infantry", "Infantry"], ["vehicle", "Vehicles"], ["building", "Buildings"]].filter(([target]) => tendRate(kind, target) > 0);
  if (helps.length) notes.push(`Restores ${helps.map(([target, name]) => `${num(tendRate(kind, target))} health a second to ${name}`).join(" and ")}`);
  if (passengerRoom(kind) > 0) notes.push(`Carries ${passengerRoom(kind)} Infantry`);
  if (kind === "harvester") notes.push(`Carries ${num(ECONOMY.harvesterCapacity)} Ore, worth ${num(ECONOMY.harvesterCapacity * ECONOMY.creditsPerOre)} Credits`);
  return notes.join(". ");
}

const unitKinds = Object.keys(UNIT_STATS);
const buildingKinds = Object.keys(BUILDING_STATS);
if (unitKinds.length === 0 || buildingKinds.length === 0) throw new Error("the seam gave no Units or no Buildings");

const unitRows = unitKinds.map((kind) => {
  const u = UNIT_STATS[kind];
  return `    <tr>${cell(u.name)}${cell(CLASS_NAMES[u.class] ?? u.class)}${cell(trainedAt(kind))}${cell(num(u.cost), true)}${cell(seconds(u.trainTicks), true)}${cell(num(u.maxHp), true)}${cell(num(u.speed), true)}${cell(num(u.sight), true)}${weapon(u).map((x) => cell(x, true)).join("")}${cell(unitNote(kind))}</tr>`;
}).join("\n");

const buildingRows = buildingKinds.map((kind) => {
  const b = BUILDING_STATS[kind];
  const trains = (TRAINS[kind] ?? []).map((k) => UNIT_STATS[k].name).join(", ");
  const from = HQ_BUILDS.includes(kind) ? "Built by the HQ" : "You start with it";
  return `    <tr>${cell(b.name)}${cell(num(b.cost), true)}${cell(b.buildTicks > 0 ? seconds(b.buildTicks) : none, true)}${cell(num(b.maxHp), true)}${cell(`${b.width} by ${b.height}`, true)}${cell(num(b.sight), true)}${cell(power(kind), true)}${weapon(b).map((x) => cell(x, true)).join("")}${cell(trains ? `${from}. Trains ${trains}` : from)}</tr>`;
}).join("\n");

writePage("reference.html", "Units and Buildings", "Every Unit and Building in Ironfront with its cost, health, speed and weapon numbers.", `
<h1>Units and Buildings</h1>
<p class="lede">Every number here is read from the game's code each time the site is published, so this page always matches the build you play.</p>

<h2>Units</h2>
<div class="table-wrap"><table>
  <thead><tr><th>Unit</th><th>Class</th><th>Trained at</th><th class="num">Credits</th><th class="num">Time</th><th class="num">Health</th><th class="num">Speed</th><th class="num">Sight</th>${WEAPON_HEADS}<th>Notes</th></tr></thead>
  <tbody>
${unitRows}
  </tbody>
</table></div>

<h2>Buildings</h2>
<div class="table-wrap"><table>
  <thead><tr><th>Building</th><th class="num">Credits</th><th class="num">Time</th><th class="num">Health</th><th class="num">Cells</th><th class="num">Sight</th><th class="num">Power</th>${WEAPON_HEADS}<th>Notes</th></tr></thead>
  <tbody>
${buildingRows}
  </tbody>
</table></div>

<h2>Reading the numbers</h2>
<ul>
  <li><b>Speed</b> is Cells a second on open ground. <b>Sight</b> and <b>Range</b> are in Cells.</li>
  <li><b>Time</b> is how long it takes to train or build.</li>
  <li><b>Power</b> is what a Building supplies (+) or draws (-) while it stands. A Player who draws more than it supplies is short of power.</li>
  <li><b>Damage / s</b> is damage divided by the time between shots.</li>
  <li><b>vs Infantry</b>, <b>vs Vehicles</b> and <b>vs Buildings</b> are what a shot's damage is multiplied by for what it hits: ×1 is full damage.</li>
  <li>The game runs at ${num(TICKS_PER_SECOND)} Ticks a second.</li>
</ul>

<h2>Other numbers</h2>
<ul>
  <li>You start with ${num(ECONOMY.startingCredits)} Credits.</li>
  <li>A Cell of an Ore Field holds ${num(ECONOMY.orePerCell)} Ore. A Harvester carries ${num(ECONOMY.harvesterCapacity)} and takes ${seconds(ECONOMY.unloadTicks)} to unload.</li>
  <li>A Building that trains Units can have ${num(TRAINING.queueSize)} queued.</li>
  <li>A new Building goes at most ${num(PLACEMENT.maxGap)} empty Cells from one you already have.</li>
  <li>A Troop Carrier carries ${num(TROOP_CARRIER.capacity)} Infantry, and when it stops after a Drive it Collects idle Infantry within ${num(TROOP_CARRIER.collectRadius)} Cells.</li>
</ul>
`, { broad: true });
console.log(`reference: ${unitKinds.length} Units, ${buildingKinds.length} Buildings -> public/docs/reference.html`);
