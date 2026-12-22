import { RIVERFORD } from "../game/maps/riverford";
import {
  advanceTick,
  type BuildingKind,
  type CellPos,
  type Command,
  type CommandResult,
  createMatch,
  type EntityId,
  getMatchStatus,
  getPlayerView,
  issueCommand,
  type Match,
  type PlayerId,
} from "../sim";
import { createOpponent, type Opponent, THINK_EVERY_TICKS } from "../opponent/opponent";
import {
  type Camera,
  centreCamera,
  clampCamera,
  DEFAULT_CELL_PX,
  screenToCell,
  screenToMap,
  scrollCamera,
  scrollDirection,
  type Size,
  type WheelEvent,
  wheelZoomStep,
  zoomCamera,
} from "./camera";
import {
  type ControlGroups,
  groupCentre,
  type GroupKeyPress,
  groupNumbers,
  groupPress,
  NO_GROUPS,
  pruneGroups,
  saveGroup,
  selectGroup,
} from "./controlGroups";
import { computeLayout, contains, edgeScroll, type Layout, toMapView } from "./layout";
import { type Clock, interpolationAlpha, stepClock } from "./loop";
import { cameraOnMinimapPoint, minimapToCell } from "./minimap";
import {
  LINE_PLACING_HINT,
  lineHint,
  placedByDragging,
  type PlacingLinePreview,
  type PlacingOutcome,
  BLOCKED_PLACEMENT_HINT,
  BLOCKED_PLACEMENT_HINT_SECONDS,
  blockedPlacementNews,
  placingLinePreview,
  placingLineRelease,
  placingMapClick,
  placingPreview,
} from "./placing";
import { present, type Presentation } from "./presentation";
import { type Overlay, Renderer } from "./renderer";
import { ATTACK_MOVE_HINT, attackMoveClick, type AttackMoveOutcome, canArmAttackMove } from "./attackMoveMode";
import { groundTarget, rightClickCommands, unloadCommand } from "./commandChoice";
import { FIRST_TAB, type BuildTabId, nextTab } from "./buildTabs";
import { helpHint, helpKeyScroll, helpScreen, helpWheelScroll } from "./help";
import { backAction, keyAction, worksUnderHelp, worksUnderScreen } from "./keys";
import { type ScreenOverlay, screenOverlay } from "./screenOverlay";
import {
  boxSelect,
  clickSelect,
  isDoubleClick,
  isDrag,
  ownBuildingAt,
  pruneSelection,
  sameKindInBox,
  type Selection,
  unitAt,
  type UnitClick,
  unitsInBox,
} from "./selection";
import { createAlertChime } from "./sfx/alertChime";
import { matchEndAlert } from "./sfx/alertQueue";
import { createAlerts } from "./sfx/alerts";
import { createAlertVoice } from "./sfx/alertVoice";
import { createSoundEngine } from "./sfx/engine";
import { alertForEvent } from "./sfx/eventCues";
import { createMusic } from "./sfx/musicPlayer";
import { moodFor } from "./sfx/musicTimeline";
import { listenerFor } from "./sfx/hearing";
import { channelGain, storageOrNull } from "./sfx/mixer";
import { createSfx } from "./sfx/sfx";
import { soundStripAction } from "./sfx/soundStrip";
import { sellKeyCommand } from "./sellPanel";
import {
  type ButtonTarget,
  creditsShortPress,
  type LockedPress,
  lockedPress,
  showsBuildMenu,
  sidePanelPress,
  tabPress,
} from "./sidePanel";

// Wires the browser to the Simulation: a fixed-Tick clock, the camera, input
// (selection stays here; Commands go to the Simulation) and drawing.

const HUMAN: PlayerId = 0;
const COMPUTER: PlayerId = 1;

const canvas = document.querySelector<HTMLCanvasElement>("#game")!;
const renderer = new Renderer(canvas);
/** A fresh seed for every Match, so a restart is not a replay. */
const newSeed = (): number => (Date.now() ^ (performance.now() * 1000)) >>> 0;
let match: Match = createMatch(RIVERFORD, newSeed(), { starts: "random" });
let opponent: Opponent = createOpponent(COMPUTER, newSeed());
/** Ticks run in this Match, counted here so the Opponent's cadence costs no PlayerView on the Ticks between. */
let ticksRun = 0;

/**
 * One Tick of the Match. The Computer Opponent thinks first on its cadence,
 * from its own view, and its Commands go in like the person's.
 */
function step(): void {
  if (ticksRun % THINK_EVERY_TICKS === 0 && getMatchStatus(match).state === "running") {
    for (const command of opponent.think(getPlayerView(match, COMPUTER))) issueCommand(match, COMPUTER, command);
  }
  const before = getMatchStatus(match);
  advanceTick(match);
  ticksRun++;
  const ended = matchEndAlert(before, getMatchStatus(match), HUMAN);
  if (ended) alerts.raise(ended, playSeconds);
}

let screen: Size = { width: window.innerWidth, height: window.innerHeight };
let layout: Layout = computeLayout(screen);
/** The camera's screen size: the Map view, not the whole window, so nothing sits under the side panel. */
let viewSize: Size = layout.mapView;
let view = getPlayerView(match, HUMAN);
/** Facings, Turret aim, effects, wrecks and the like: client-only, moved on once for every Tick's view (ADR 0002). */
let presentation: Presentation = present(null, view).state;
const mapSize = { width: view.map.width, height: view.map.height };

function cameraOnHq(): Camera {
  const hq = view.buildings.find((b) => b.owner === HUMAN && b.kind === "hq");
  // Every Match starts at the same zoom, whatever the last one ended at.
  return centreCamera({ x: (hq?.x ?? 0) + 1.5, y: (hq?.y ?? 0) + 1.5 }, DEFAULT_CELL_PX, viewSize, mapSize);
}
let camera: Camera = cameraOnHq();
/** While paused the Simulation gets no Ticks; drawing and the camera carry on. */
let paused = false;
/** True while the help screen is up. The Match stands still under it, as under Paused, and resumes when it closes. */
let helpOpen = false;
/** How far down the help screen is scrolled, in pixels: only a window too short for all of it scrolls. */
let helpScroll = 0;
/** Opening drops a box or a minimap drag in progress, whose mouse-up would otherwise land after the screen closed. */
function setHelpOpen(open: boolean): void {
  helpOpen = open;
  if (!open) return;
  // It opens at its top each time.
  helpScroll = 0;
  drag = null;
  minimapDrag = false;
}

function resize(): void {
  const dpr = window.devicePixelRatio || 1;
  screen = { width: window.innerWidth, height: window.innerHeight };
  canvas.width = Math.round(screen.width * dpr);
  canvas.height = Math.round(screen.height * dpr);
  canvas.style.width = `${screen.width}px`;
  canvas.style.height = `${screen.height}px`;
  layout = computeLayout(screen);
  viewSize = layout.mapView;
  camera = clampCamera(camera, viewSize, mapSize);
}
window.addEventListener("resize", resize);
resize();

const soundEngine = createSoundEngine();
const sfx = createSfx(soundEngine, storageOrNull(() => window.localStorage));
/** Spoken alerts: `alerts.raise(event, playSeconds)` from anywhere; said one at a time, on the alerts channel. */
const alerts = createAlerts({
  voice: createAlertVoice(),
  chime: createAlertChime(soundEngine),
  volume: () => channelGain(sfx.settings(), "alerts"),
  soundUnlocked: () => soundEngine.unlocked(),
});
/** Seconds of play: stops while paused, so alert cooldowns and waits do not run under the Paused screen. */
let playSeconds = 0;
const music = createMusic(soundEngine, newSeed());
// Browsers only let sound start from a click or key press. Captured on the window, so this runs
// before the game's own handlers and the very first click already makes its sound.
window.addEventListener("pointerdown", () => soundEngine.unlock(), { capture: true });
window.addEventListener("keydown", () => soundEngine.unlock(), { capture: true });

const keys = new Set<string>();
let mouse: { x: number; y: number } | null = null;
window.addEventListener("keydown", (e) => {
  const action = keyAction(e);
  if (!action) return;
  // Tab would move the browser's focus off the game, to its address bar or a button of its own. Stopped whenever
  // the key is the game's, also under a screen where it shows no tab, so the next key press still reaches the game.
  if (action.type === "switchTab") e.preventDefault();
  // Only keys that scroll are remembered as held, so Alt+Left (the browser's Back) does not also scroll the Map.
  if (action.type === "scroll") keys.add(e.code);
  // With the help screen open the arrow keys scroll it, and go on doing so while held; the Map waits (see frame).
  if (helpOpen && action.type === "scroll") {
    helpScroll = helpKeyScroll(screen, helpScroll, action.dy);
    return;
  }
  if (e.repeat) return;
  // Only two clicks with no key press of the game's between them make a double-click (Shift alone is not one).
  if (action.type !== "scroll") lastUnitClick = null;
  // The help screen hides the Map, so only the keys that close it, and mute, do anything while it is up.
  if (helpOpen && !worksUnderHelp(action)) return;
  // Like a click, a key selects and commands nothing under a Victory, defeat or Paused screen.
  if (currentScreenOverlay() && !worksUnderScreen(action)) return;
  switch (action.type) {
    case "togglePause":
      paused = !paused;
      return;
    case "toggleHelp":
      setHelpOpen(!helpOpen);
      return;
    case "back": {
      const back = backAction(helpOpen, placing !== null, attackMoveArmed);
      if (back === "closeHelp") setHelpOpen(false);
      else if (back === "cancelPlacement") placing = null;
      else if (back === "cancelAttackMove") attackMoveArmed = false;
      else paused = !paused;
      return;
    }
    case "zoom":
      camera = zoomCamera(camera, action.steps, zoomAnchor(mouse), viewSize, mapSize);
      return;
    case "attackMove":
      if (canArmAttackMove(selection, placing !== null)) attackMoveArmed = true;
      return;
    case "stop":
      if (selection.size > 0 && issue({ type: "stop", unitIds: [...selection] }).ok) {
        attackMoveArmed = false;
        sfx.play("commandAck");
      }
      return;
    case "unload": {
      const command = unloadCommand(view, selection);
      // The Passengers' own sound comes with the next Tick's view, like every sound of the Match.
      if (command && issue(command).ok) sfx.play("commandAck");
      return;
    }
    case "sell": {
      const command = sellKeyCommand(view, selection.size, selectedBuilding);
      if (command) sell(command);
      return;
    }
    case "muteAll":
      // Works under the Paused screen too: silencing the game is never blocked.
      sfx.apply({ type: "muteAll" });
      return;
    case "controlGroup":
      pressGroupKey(action.group, action.save);
      return;
    case "menuButton":
      pressSidePanel({ index: action.index }, "left");
      return;
    case "switchTab":
      // Only where the tabs show: with a Building selected its own menu is up, and a tab changed unseen would surprise later.
      if (showsBuildMenu(view, selectedBuilding)) showBuildTab(nextTab(buildTab));
      return;
    case "scroll":
      // Held, not pressed: the frame reads the held keys.
      return;
  }
});
window.addEventListener("keyup", (e) => keys.delete(e.code));
window.addEventListener("blur", () => keys.clear());
window.addEventListener("mousemove", (e) => (mouse = { x: e.clientX, y: e.clientY }));
document.addEventListener("mouseleave", () => (mouse = null));

/** How long the marker of a move, Attack-move or rally point stays on the ground. */
const MOVE_MARKER_MS = 600;

let selection: Selection = new Set();
/** The selected own Building. Selecting Units clears it, and selecting it clears the Units. */
let selectedBuilding: EntityId | null = null;
/** The person's Control Groups: saved selections, client state like the selection. */
let groups: ControlGroups = NO_GROUPS;
/** Each grouped Unit's number for the renderer, rebuilt only when the groups change rather than every frame. */
let groupNumberOf = groupNumbers(groups);
function setGroups(next: ControlGroups): void {
  if (next === groups) return;
  groups = next;
  groupNumberOf = groupNumbers(groups);
}
let lastGroupPress: GroupKeyPress | null = null;

/** A Control Group's key: saves the selection as the group, or selects it and, on a quick second press, looks at it. */
function pressGroupKey(group: number, save: boolean): void {
  if (save) {
    setGroups(saveGroup(groups, group, selection));
    // A press of the number right after saving is a first press, not the second of a pair.
    lastGroupPress = null;
    return;
  }
  const units = selectGroup(groups, group, view.units);
  // A group with nobody left does nothing, so the selection is not lost to a stray key.
  if (!units) return;
  selection = units;
  selectedBuilding = null;
  const press = groupPress(lastGroupPress, group, performance.now());
  lastGroupPress = press.last;
  const centre = press.centre ? groupCentre(groups, group, view.units) : null;
  if (centre) camera = centreCamera(centre, camera.cellPx, viewSize, mapSize);
}

/** The last click that landed on an own Unit, to tell when the next one makes a double-click. */
let lastUnitClick: UnitClick | null = null;
let drag: { start: { x: number; y: number }; now: { x: number; y: number } } | null = null;
let moveMarker: { cell: CellPos; at: number; kind: "move" | "attackMove" } | null = null;
/** True after the A key, until the next click: that click says where the selected Units attack-move to. */
let attackMoveArmed = false;

/** Acts on a click while an Attack-move is armed. */
function onAttackMoveOutcome(outcome: AttackMoveOutcome): void {
  if (outcome.type === "stay") return;
  attackMoveArmed = false;
  if (outcome.type === "cancel") return;
  // The Simulation can still refuse (nowhere to stand near the Cell): then nothing is marked or acknowledged.
  if (!issue(outcome.command).ok) return;
  moveMarker = { cell: outcome.command.target, at: performance.now(), kind: "attackMove" };
  sfx.play("commandAck");
}
/** True while the left button, pressed on the minimap, is held: the camera follows the mouse there. */
let minimapDrag = false;

function moveCameraToMinimap(at: { x: number; y: number }): void {
  camera = cameraOnMinimapPoint(layout.minimap, mapSize, viewSize, camera.cellPx, at.x, at.y);
}

function issue(command: Command): CommandResult {
  return issueCommand(match, HUMAN, command);
}

/** Right-click with Units selected: issues what commandChoice.ts picks for the point, a Map position in Cell units. */
function rightClickAt(point: { x: number; y: number }): void {
  let heard = false;
  for (const command of rightClickCommands(view, selection, point)) {
    const accepted = issue(command).ok;
    const ground = groundTarget(command);
    if (ground) moveMarker = { cell: ground, at: performance.now(), kind: "move" };
    // A click on the ground is always answered. An attack, a Tend or a Board the Simulation refuses did
    // nothing (nobody selected is armed, say), so nothing is acknowledged.
    if (accepted || ground) heard = true;
  }
  if (heard) sfx.play("commandAck");
}

/** The finished Building being placed, while the person picks a spot; null otherwise. */
let placing: BuildingKind | null = null;
/** The Cell the mouse button went down on while placing a Building laid in lines (the Wall), until it comes up; null otherwise. */
let lineStart: CellPos | null = null;

/** The build tab on show in the side panel. It stays as the person left it while another menu is up, and through placing. */
let buildTab: BuildTabId = FIRST_TAB;

/** Shows a build tab, by its key or a click on it. */
function showBuildTab(tab: BuildTabId): void {
  if (tab === buildTab) return;
  buildTab = tab;
  sfx.play("menuClick");
}

/** How long a locked button's frame stays lit after a press on it. */
const LOCKED_PRESS_MS = 900;
/** The locked button last pressed and when, so its frame can light up over the reason it reads. */
let lockedPressed: { readonly kind: LockedPress["kind"]; readonly at: number } | null = null;

/** A click on, or the menu key of, a side panel button: the build menu's or the selected trainer's. */
function pressSidePanel(target: ButtonTarget, button: "left" | "right"): void {
  // A left-click on a tab shows it and presses nothing; a key never lands on the tab row.
  const tab = "point" in target && button === "left" ? tabPress(view, selectedBuilding, layout.buttons, target.point) : null;
  if (tab) {
    showBuildTab(tab);
    return;
  }
  const action = sidePanelPress(view, selectedBuilding, buildTab, layout.buttons, target, button);
  if (!action) {
    // A locked button gives no Command: all a press does is point at the reason it reads.
    const locked = lockedPress(view, selectedBuilding, buildTab, layout.buttons, target, button);
    if (locked) lockedPressed = { kind: locked.kind, at: performance.now() };
    if (creditsShortPress(view, selectedBuilding, buildTab, layout.buttons, target, button)) {
      alerts.raise({ kind: "creditsShort" }, playSeconds);
    }
    return;
  }
  sfx.play("menuClick");
  // The panel was used instead: the armed Attack-move is dropped, so a Building put on the cursor owns the next click.
  attackMoveArmed = false;
  if (action.type === "place") {
    placing = action.kind;
    return;
  }
  if (action.command.type === "sell") {
    sell(action.command);
    return;
  }
  issue(action.command);
  // Show the new state at once rather than on the next Tick.
  view = getPlayerView(match, HUMAN);
}

/**
 * Gives a Sell Command, from the button or the key. The Building is gone on
 * the Command, so the selection lets go of it at once and the panel is the
 * build menu again; its dust and sound come with the next Tick's view, like
 * every sound of the Match.
 */
function sell(command: Command): void {
  if (!issue(command).ok) return;
  selectedBuilding = null;
  view = getPlayerView(match, HUMAN);
}

/** The last blocked placement the person was told of: the Tick it was blocked in, and until when (in seconds of play) the words stay up. */
let blockedTold: { readonly tick: number; readonly until: number } | null = null;

/** Tells the person, once, of a placement in the view that was blocked: the words at the bottom of the Map view and the refusal sound. */
function tellBlockedPlacement(): void {
  const tick = blockedPlacementNews(view, blockedTold?.tick ?? null);
  if (tick === null) return;
  blockedTold = { tick, until: playSeconds + BLOCKED_PLACEMENT_HINT_SECONDS };
  sfx.play("cantBuild");
}

/** Acts on a click on the Map while placing. */
function onPlacingOutcome(outcome: PlacingOutcome): void {
  switch (outcome.type) {
    case "place":
      // The Simulation decides on the same view as the preview, so a refusal here is rare (the Match just ended, say).
      if (issueCommand(match, HUMAN, outcome.command).ok) {
        placing = null;
        view = getPlayerView(match, HUMAN);
        // Its sound comes with the presentation's "building placed" event on the next Tick, like every other Building's.
        // Accepted is not placed: a Building the person could not see may have been in the way, and that is told at once.
        tellBlockedPlacement();
      } else {
        sfx.play("cantBuild");
      }
      return;
    case "cantBuildThere":
      // Placing carries on.
      sfx.play("cantBuild");
      return;
    case "cancel":
      placing = null;
      return;
  }
}

/** The Cell under a point of the window, on the Map or off its edge. */
function cellUnder(at: { x: number; y: number }): CellPos {
  const m = toMapView(layout, at);
  return screenToCell(camera, m.x, m.y);
}

/** The line being dragged, from the Cell the button went down on to the Cell under the mouse; null when none is. */
function linePreview(): PlacingLinePreview | null {
  if (!placing || !lineStart || !mouse) return null;
  // Wherever the mouse is, the side panel included: letting go there lays the line this shows.
  return placingLinePreview(view, placing, lineStart, cellUnder(mouse));
}

/** The footprint preview under the mouse, or null when not placing or off the Map view. */
function placementPreview(): Overlay["placement"] {
  const line = linePreview();
  if (line) return line;
  if (!placing || !mouse || !contains(layout.mapView, mouse.x, mouse.y)) return null;
  const m = toMapView(layout, mouse);
  return placingPreview(view, placing, screenToCell(camera, m.x, m.y));
}

// Right-click is the move, attack and harvest button, so the browser menu must not open over the Map.
canvas.addEventListener("contextmenu", (e) => e.preventDefault());
canvas.addEventListener("mousedown", (e) => {
  const at = { x: e.clientX, y: e.clientY };
  // Any click closes the help screen, and does nothing else.
  if (helpOpen) {
    setHelpOpen(false);
    return;
  }
  // A Victory, defeat or Paused screen takes every click: nothing is ordered from under it.
  const cover = currentScreenOverlay();
  if (cover) {
    if (e.button === 0 && cover.button && contains(cover.button.rect, at.x, at.y)) restart();
    return;
  }
  if (attackMoveArmed && (e.button === 0 || e.button === 2)) {
    // An armed Attack-move takes the next click on the Map or the minimap. The panel still works under it:
    // a left-click there leaves it armed, and a right-click cancels it and still reaches the button.
    const onMinimap = contains(layout.minimap, at.x, at.y);
    const onMap = contains(layout.mapView, at.x, at.y);
    if (!onMinimap && !onMap) {
      if (e.button === 2) attackMoveArmed = false;
    } else {
      const inMapView = toMapView(layout, at);
      const cell = onMinimap
        ? minimapToCell(layout.minimap, mapSize, at.x, at.y)
        : onMap
          ? screenToCell(camera, inMapView.x, inMapView.y)
          : null;
      onAttackMoveOutcome(attackMoveClick(selection, cell, mapSize, e.button === 0 ? "left" : "right"));
      return;
    }
  }
  if (e.button === 0 && contains(layout.minimap, at.x, at.y)) {
    minimapDrag = true;
    moveCameraToMinimap(at);
    return;
  }
  // Before the buttons and the Map: a click on the sound strip is never anything else.
  if (contains(layout.soundStrip, at.x, at.y)) {
    const change = e.button === 0 ? soundStripAction(layout.soundStrip, at.x, at.y) : null;
    if (change) {
      sfx.apply(change);
      // After the change, so the click is heard at the new volume.
      sfx.play("menuClick");
    }
    return;
  }
  if (contains(layout.buttons, at.x, at.y)) {
    pressSidePanel({ point: at }, e.button === 0 ? "left" : "right");
    return;
  }
  // The side panel is not the Map: no selection box or order starts there.
  if (!contains(layout.mapView, at.x, at.y)) return;
  // From here on the point is on the Map, so it is measured from the Map view's corner, as the camera is.
  const inView = toMapView(layout, at);
  if (placing) {
    // While placing, a Map click never selects or orders anyone about.
    if (e.button === 0 && placedByDragging(placing)) {
      // A line begins: it is laid when the button comes up, on this Cell for a click with no drag.
      lineStart = screenToCell(camera, inView.x, inView.y);
    } else if (e.button === 0 || e.button === 2) {
      // A right-click cancels placing, and with it a line being dragged.
      lineStart = null;
      const cell = screenToCell(camera, inView.x, inView.y);
      onPlacingOutcome(placingMapClick(view, placing, cell, e.button === 0 ? "left" : "right"));
    }
    return;
  }
  if (e.button !== 0) lastUnitClick = null;
  if (e.button === 0) {
    drag = { start: at, now: at };
  } else if (e.button === 2 && selection.size === 0 && selectedBuilding !== null) {
    const cell = screenToCell(camera, inView.x, inView.y);
    if (issueCommand(match, HUMAN, { type: "setRallyPoint", buildingId: selectedBuilding, target: cell }).ok) {
      view = getPlayerView(match, HUMAN);
      moveMarker = { cell, at: performance.now(), kind: "move" };
      sfx.play("commandAck");
    }
  } else if (e.button === 2 && selection.size > 0) {
    rightClickAt(screenToMap(camera, inView.x, inView.y));
  }
});
/** What stays put through a zoom: the point under the mouse when it is over the Map, otherwise the middle of the Map view. */
function zoomAnchor(at: { x: number; y: number } | null): { x: number; y: number } {
  return at && contains(layout.mapView, at.x, at.y)
    ? toMapView(layout, at)
    : { x: viewSize.width / 2, y: viewSize.height / 2 };
}

let lastWheel: WheelEvent | null = null;
canvas.addEventListener(
  "wheel",
  (e) => {
    // Ctrl or Cmd with the wheel is the browser's own zoom, and stays so.
    if (e.ctrlKey || e.metaKey) return;
    // The page never scrolls: the game fills the window.
    e.preventDefault();
    const at = { x: e.clientX, y: e.clientY };
    // Over the help screen the wheel scrolls it, wherever the mouse is: the screen covers everything.
    if (helpOpen) {
      helpScroll = helpWheelScroll(screen, helpScroll, e.deltaY, e.deltaMode);
      return;
    }
    // Only over the Map: the wheel over the side panel and its minimap does nothing.
    if (currentScreenOverlay() || !contains(layout.mapView, at.x, at.y)) return;
    const wheel = wheelZoomStep(e.deltaY, lastWheel, performance.now());
    lastWheel = wheel.last;
    if (wheel.step !== 0) camera = zoomCamera(camera, wheel.step, zoomAnchor(at), viewSize, mapSize);
  },
  { passive: false },
);
window.addEventListener("mousemove", (e) => {
  if (minimapDrag) moveCameraToMinimap({ x: e.clientX, y: e.clientY });
  if (drag) drag.now = { x: e.clientX, y: e.clientY };
});
window.addEventListener("mouseup", (e) => {
  if (e.button === 0) minimapDrag = false;
  if (e.button === 0 && lineStart) {
    const from = lineStart;
    lineStart = null;
    // Escape may have cancelled placing with the button still down: then nothing is laid.
    if (placing) onPlacingOutcome(placingLineRelease(view, placing, from, cellUnder({ x: e.clientX, y: e.clientY })));
    return;
  }
  if (e.button !== 0 || !drag) return;
  const end = { x: e.clientX, y: e.clientY };
  if (isDrag(drag.start, end)) {
    const start = toMapView(layout, drag.start);
    const stop = toMapView(layout, end);
    const a = screenToMap(camera, start.x, start.y);
    const b = screenToMap(camera, stop.x, stop.y);
    selection = boxSelect(selection, unitsInBox(view.units, a, b, HUMAN), e.shiftKey);
    selectedBuilding = null;
    // Only two clicks with nothing between them make a double-click.
    lastUnitClick = null;
  } else {
    const stop = toMapView(layout, end);
    const point = screenToMap(camera, stop.x, stop.y);
    const hit = unitAt(view.units, point, HUMAN);
    const click = hit ? { unitId: hit.id, atMs: performance.now(), x: end.x, y: end.y } : null;
    if (hit && click && isDoubleClick(lastUnitClick, click)) {
      // The first click already selected the Unit at once; the second widens that to its kind, on screen only.
      const corner = screenToMap(camera, viewSize.width, viewSize.height);
      const sameKind = sameKindInBox(view.units, hit, screenToMap(camera, 0, 0), corner, HUMAN);
      selection = boxSelect(selection, sameKind, e.shiftKey);
      selectedBuilding = null;
      // A third quick click starts again as a single click.
      lastUnitClick = null;
    } else {
      // A Unit wins over the Building behind it; a plain click on an own Building selects just that.
      const building = !hit && !e.shiftKey ? ownBuildingAt(view.buildings, point, HUMAN) : null;
      selection = building ? new Set() : clickSelect(selection, hit?.id ?? null, e.shiftKey);
      selectedBuilding = building?.id ?? null;
      lastUnitClick = click;
    }
  }
  drag = null;
});

function currentScreenOverlay(): ScreenOverlay | null {
  return screenOverlay(getMatchStatus(match), paused, HUMAN, screen);
}

/** Throws away the Match and everything the client kept about it, and starts a fresh one. */
function restart(): void {
  match = createMatch(RIVERFORD, newSeed(), { starts: "random" });
  // The old Opponent's notes name Units of the old Match.
  opponent = createOpponent(COMPUTER, newSeed());
  ticksRun = 0;
  view = getPlayerView(match, HUMAN);
  presentation = present(null, view).state;
  camera = cameraOnHq();
  selection = new Set();
  // Ids start again from 1 in the new Match, so a kept id could name a different Building or Unit.
  selectedBuilding = null;
  setGroups(NO_GROUPS);
  lastGroupPress = null;
  lastUnitClick = null;
  drag = null;
  moveMarker = null;
  placing = null;
  // Ticks start again from 0 in the new Match, so a kept Tick would hide its first blocked placement.
  blockedTold = null;
  // A new Match opens on the tab its first Buildings are on.
  buildTab = FIRST_TAB;
  attackMoveArmed = false;
  paused = false;
  helpOpen = false;
  clock = { accumulatedMs: 0 };
  // "Defeat" may still be being said, and the old Match's cooldowns would swallow the new one's first alerts.
  alerts.reset();
}

/** Set only from the dev hook below: whose view is drawn, when not the person's. */
let peekPlayer: PlayerId | null = null;

/** Takes the view of the Tick just run, moves the presentation on by it and plays what happened in it. */
function showTick(): void {
  view = getPlayerView(match, HUMAN);
  tellBlockedPlacement();
  const next = present(presentation, peekPlayer === null ? view : getPlayerView(match, peekPlayer));
  presentation = next.state;
  // Only what the view shows is in the events, so nothing under Fog of War is heard.
  for (const event of next.events) {
    sfx.playEvent(event);
    // Alerts are for the person's own things: not for the other Player's while a dev peek shows its view.
    const alert = presentation.playerId === HUMAN ? alertForEvent(event, HUMAN) : null;
    if (alert) alerts.raise(alert, playSeconds);
  }
}

// A hook for screenshots and manual poking in dev builds only; production has no way in.
if (import.meta.env.DEV) {
  Object.assign(window, {
    __ironfront: {
      // A getter, as a restart replaces the Match.
      get match() {
        return match;
      },
      issue,
      issueAs: (player: PlayerId, command: Command) => issueCommand(match, player, command),
      advance: (ticks = 1) => {
        for (let i = 0; i < ticks; i++) {
          step();
          showTick();
        }
      },
      view: () => view,
      presentation: () => presentation,
      camera: () => camera,
      selection: () => selection,
      attackMoveArmed: () => attackMoveArmed,
      helpOpen: () => helpOpen,
      helpScroll: () => helpScroll,
      buildTab: () => buildTab,
      layout: () => layout,
      groups: () => groups,
      /** Centres the camera on a Cell. */
      lookAt: (x: number, y: number) => {
        camera = centreCamera({ x: x + 0.5, y: y + 0.5 }, camera.cellPx, viewSize, mapSize);
      },
      /** Draws another Player's view (the Opponent's base under its own eyes); null goes back to the person's. */
      peek: (player: PlayerId | null) => (peekPlayer = player),
      sfx,
      soundEngine,
      alerts,
      playSeconds: () => playSeconds,
      music,
    },
  });
}

/** Longest frame the camera honours, so a backgrounded tab doesn't fling it across the Map. */
const MAX_CAMERA_FRAME_MS = 100;

let clock: Clock = { accumulatedMs: 0 };
// Set on the first frame: rAF timestamps can be earlier than a performance.now() taken at load.
let last: number | null = null;

function frame(now: number): void {
  const frameMs = last === null ? 0 : Math.max(0, now - last);
  last = now;

  // Under Paused or the help screen the Match stands still.
  const halted = paused || helpOpen;
  // No time builds up then, so resuming doesn't burst through missed Ticks.
  const stepped = stepClock(clock, halted ? 0 : frameMs);
  clock = stepped.clock;
  // Every Tick's view is shown to the presentation, not just the last: a shot is only in the view of its own Tick.
  for (let i = 0; i < stepped.ticks; i++) {
    step();
    showTick();
  }
  if (stepped.ticks > 0) {
    selection = pruneSelection(selection, view.units);
    setGroups(pruneGroups(groups, view.units));
    if (!view.buildings.some((b) => b.id === selectedBuilding)) selectedBuilding = null;
  }
  // Everyone it was for has gone: nothing is left to send.
  if (attackMoveArmed && selection.size === 0) attackMoveArmed = false;
  /** True when a screen is over the Map, so nothing about the next click on it is shown. */
  const covered = helpOpen || currentScreenOverlay() !== null;
  canvas.style.cursor = attackMoveArmed && !covered ? "crosshair" : "";
  // Nothing left to place (cancelled, or the Match ended): leave placement mode.
  if (placing && !view.production?.ready) placing = null;
  // Placing ended some other way (Escape, a right-click, a restart) with the button still down: no line is left to lay.
  if (!placing) lineStart = null;
  const line = covered ? null : linePreview();
  const placingHint = line ? lineHint(line) : placing && placedByDragging(placing) ? LINE_PLACING_HINT : null;
  const blockedHint = blockedTold && playSeconds < blockedTold.until ? BLOCKED_PLACEMENT_HINT : null;

  const cameraSeconds = Math.min(frameMs, MAX_CAMERA_FRAME_MS) / 1000;
  // The help screen hides the Map, so the camera stays put under it: a mouse resting at an edge would scroll it unseen.
  if (!helpOpen) {
    camera = scrollCamera(camera, scrollDirection(keys, edgeScroll(layout, mouse)), cameraSeconds, viewSize, mapSize);
  }
  // A halted game is quiet; the audio clock stops with it, so sounds and music carry on from where they were.
  soundEngine.setPaused(halted);
  music.setMood(moodFor(getMatchStatus(match), HUMAN));
  sfx.setListener(listenerFor(camera, viewSize));
  if (!halted) playSeconds += frameMs / 1000;
  alerts.update(playSeconds, halted);
  const markerAge = moveMarker ? (now - moveMarker.at) / MOVE_MARKER_MS : 1;
  if (markerAge >= 1) moveMarker = null;
  const drawn = peekPlayer === null ? view : getPlayerView(match, peekPlayer);
  renderer.draw(drawn, camera, screen, layout, interpolationAlpha(clock), {
    selection,
    groupNumbers: groupNumberOf,
    dragBox:
      drag && isDrag(drag.start, drag.now) ? { a: toMapView(layout, drag.start), b: toMapView(layout, drag.now) } : null,
    moveMarker: moveMarker ? { cell: moveMarker.cell, age: Math.max(0, markerAge), kind: moveMarker.kind } : null,
    // Not under a screen, where no click reaches the Map. What the next click does comes before the help key's name.
    hint: covered ? null : attackMoveArmed ? ATTACK_MOVE_HINT : (placingHint ?? blockedHint ?? helpHint(playSeconds)),
    placement: placementPreview(),
    placing,
    buildTab,
    pressedLocked: lockedPressed && now - lockedPressed.at < LOCKED_PRESS_MS ? lockedPressed.kind : null,
    selectedBuilding,
    presentation,
    sound: sfx.settings(),
    alert: alerts.banner(playSeconds),
    screen: currentScreenOverlay(),
    help: helpOpen ? helpScreen(screen, helpScroll) : null,
  });
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
