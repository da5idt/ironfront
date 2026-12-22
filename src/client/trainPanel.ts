import {
  type BuildingKind,
  type BuildingView,
  type Command,
  type EntityId,
  type LockedView,
  TRAINING,
  type TrainingView,
  TRAINS,
  UNIT_STATS,
  type UnitKind,
} from "../sim";
import { menuButtonRects } from "./buildPanel";
import { contains, type Rect, TRAIN_MENU_SLOTS } from "./layout";

// The side panel's train buttons, shown in place of the HQ's build buttons
// while an own Building that trains Units is selected. Pure, like buildPanel.ts,
// so main.ts hit-tests and the painter draws from the same functions.

export interface TrainButton {
  readonly kind: UnitKind;
  readonly rect: Rect;
}

export interface TrainButtonState {
  /** "locked", "unaffordable" and "full" are greyed out; "locked" is for a Unit that needs a Building to stand first. */
  readonly status: "available" | "locked" | "unaffordable" | "full";
  /** How many of this Unit are in the queue. */
  readonly queued: number;
  /** Progress of this Unit when it is the one in training, else null. */
  readonly progress: number | null;
}

/** An own Building that trains Units, as the view shows it. */
export type Trainer = BuildingView & { readonly training: TrainingView };

/** The selected Building when it is an own one that trains Units; null sends the panel back to the HQ's buttons. */
export function trainerOf(buildings: readonly BuildingView[], selected: EntityId | null): Trainer | null {
  if (selected === null) return null;
  // The view only fills in `training` for the Player's own trainers.
  return buildings.find((b): b is Trainer => b.id === selected && b.training !== null) ?? null;
}

export function trainButtons(area: Rect, building: BuildingKind): TrainButton[] {
  const kinds = TRAINS[building] ?? [];
  // Laid out like a build button, so both menus show a picture the same way.
  const rects = menuButtonRects(area, kinds.length, TRAIN_MENU_SLOTS);
  return kinds.map((kind, i) => ({ kind, rect: rects[i]! }));
}

export function trainButtonAt(buttons: readonly TrainButton[], x: number, y: number): UnitKind | null {
  return buttons.find((b) => contains(b.rect, x, y))?.kind ?? null;
}

/** `locked` is the view's locked Units: a Unit listed there is locked, ahead of a full queue and of Credits. */
export function trainButtonState(
  credits: number,
  training: TrainingView,
  kind: UnitKind,
  locked: LockedView["units"],
): TrainButtonState {
  const queued = training.queue.filter((k) => k === kind).length;
  const progress = training.queue[0] === kind ? training.progress : null;
  const status =
    kind in locked
      ? "locked"
      : training.queue.length >= TRAINING.queueSize
        ? "full"
        : credits >= UNIT_STATS[kind].cost
          ? "available"
          : "unaffordable";
  return { status, queued, progress };
}

/**
 * Left-click queues one more. Right-click cancels, but only on the button of
 * the newest queued Unit: cancelTraining always takes the newest, and a
 * right-click on another button would otherwise cancel a Unit it doesn't show.
 * That holds on a locked button too: what was queued before it locked is still the person's to cancel.
 */
export function trainClick(
  buildingId: EntityId,
  training: TrainingView,
  credits: number,
  kind: UnitKind,
  button: "left" | "right",
  locked: LockedView["units"],
): Command | null {
  if (button === "right") {
    return training.queue.at(-1) === kind ? { type: "cancelTraining", buildingId } : null;
  }
  return trainButtonState(credits, training, kind, locked).status === "available" ? { type: "train", buildingId, kind } : null;
}
