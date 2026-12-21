import { describe, expect, it } from "vitest";
import { ROCKET_FLIGHT_SECONDS } from "../art/effectArt";
import { type Layer, RECIPES, recipeDuration, SOUND_NAMES } from "./recipes";

const frequencies = (layer: Layer): number[] => [layer.from, layer.to];

describe("sound recipes", () => {
  it("has one recipe for every sound the ticket lists", () => {
    expect([...SOUND_NAMES].sort()).toEqual(
      [
        "rifle",
        "raiderGun",
        "turretCannon",
        "tankCannon",
        "rocketLauncher",
        "rocketHit",
        "impact",
        "smallExplosion",
        "largeExplosion",
        "unitDeath",
        "buildingPlaced",
        "buildingReady",
        "unitTrained",
        "commandAck",
        "menuClick",
        "cantBuild",
        "board",
        "unload",
        "heal",
        "repair",
        "sell",
      ].sort(),
    );
    for (const name of SOUND_NAMES) expect(RECIPES[name].layers.length).toBeGreaterThan(0);
  });

  it("lasts as long as its last layer", () => {
    expect(
      recipeDuration({
        cap: 1,
        layers: [
          { kind: "tone", wave: "sine", start: 0, duration: 0.2, gain: 0.5, from: 440, to: 440 },
          { kind: "tone", wave: "sine", start: 0.15, duration: 0.25, gain: 0.5, from: 660, to: 660 },
        ],
      }),
    ).toBeCloseTo(0.4);
  });

  it.each(SOUND_NAMES)("%s is short, audible and inside what speakers can play", (name) => {
    const recipe = RECIPES[name];
    const duration = recipeDuration(recipe);
    expect(duration).toBeGreaterThan(0.01);
    expect(duration).toBeLessThanOrEqual(1.5);
    expect(Number.isInteger(recipe.cap)).toBe(true);
    expect(recipe.cap).toBeGreaterThanOrEqual(1);
    expect(recipe.cap).toBeLessThanOrEqual(4);
    for (const layer of recipe.layers) {
      expect(layer.start).toBeGreaterThanOrEqual(0);
      expect(layer.duration).toBeGreaterThan(0);
      expect(layer.gain).toBeGreaterThan(0);
      expect(layer.gain).toBeLessThanOrEqual(1);
      for (const hz of frequencies(layer)) {
        expect(hz).toBeGreaterThanOrEqual(20);
        expect(hz).toBeLessThanOrEqual(12000);
      }
    }
  });

  it("gives the rocket a launch that rises, where every gun's shot falls, and a hit that waits for the rocket to land", () => {
    const tone = (name: "rocketLauncher" | "rifle" | "raiderGun" | "turretCannon" | "tankCannon") =>
      RECIPES[name].layers.find((layer) => layer.kind === "tone")!;
    expect(tone("rocketLauncher").to).toBeGreaterThan(tone("rocketLauncher").from);
    for (const gun of ["rifle", "raiderGun", "turretCannon", "tankCannon"] as const) expect(tone(gun).to).toBeLessThan(tone(gun).from);
    // The hit is cued with the shot, as every impact is, and the rocket is still in the air then.
    expect(Math.min(...RECIPES.rocketHit.layers.map((layer) => layer.start))).toBeCloseTo(ROCKET_FLIGHT_SECONDS, 5);
    expect(RECIPES.rocketHit).not.toEqual(RECIPES.impact);
    // Lower and longer than a bullet's tick.
    expect(recipeDuration(RECIPES.rocketHit) - ROCKET_FLIGHT_SECONDS).toBeGreaterThan(recipeDuration(RECIPES.impact));
  });

  it("keeps interface sounds brief so they never trail behind the click", () => {
    for (const name of ["menuClick", "commandAck", "cantBuild"] as const) {
      expect(recipeDuration(RECIPES[name])).toBeLessThanOrEqual(0.3);
    }
  });

  it("keeps the board and unload sounds short, and tells them apart: getting in falls in pitch, getting out rises", () => {
    for (const name of ["board", "unload"] as const) {
      expect(recipeDuration(RECIPES[name])).toBeLessThanOrEqual(0.3);
      // Five get in or out within a Tick or two: the cap keeps that from stacking into one loud burst.
      expect(RECIPES[name].cap).toBeLessThanOrEqual(2);
    }
    const tone = (name: "board" | "unload") => RECIPES[name].layers.find((layer) => layer.kind === "tone")!;
    expect(tone("board").to).toBeLessThan(tone("board").from);
    expect(tone("unload").to).toBeGreaterThan(tone("unload").from);
  });

  it("spaces the heal and repair sounds out, so steady work is a sound now and then and never a drone", () => {
    for (const name of ["heal", "repair"] as const) {
      const recipe = RECIPES[name];
      // One at a time, and a good silence after each before the next may start.
      expect(recipe.cap).toBe(1);
      expect(recipe.gap).toBeGreaterThanOrEqual(recipeDuration(recipe) * 2);
      expect(recipeDuration(recipe)).toBeLessThanOrEqual(0.4);
    }
    // Soft: the heal has no noise in it and comes in gently, and neither is as loud as a shot.
    for (const layer of RECIPES.heal.layers) {
      expect(layer.kind).toBe("tone");
      expect(layer.attack).toBeGreaterThan(0);
      expect(layer.gain).toBeLessThanOrEqual(0.2);
    }
    for (const layer of RECIPES.repair.layers) expect(layer.gain).toBeLessThanOrEqual(0.3);
  });

  it("gives no gap to the sounds of a fight, which must answer every shot", () => {
    for (const name of ["rifle", "raiderGun", "turretCannon", "tankCannon", "impact", "commandAck"] as const) {
      expect(RECIPES[name].gap).toBeUndefined();
    }
  });

  it("gives the Tank's cannon a sound of its own: a harder crack than the Turret's boom, shorter, and longer than a rifle shot", () => {
    expect(RECIPES.tankCannon).not.toEqual(RECIPES.turretCannon);
    const highest = (name: "tankCannon" | "turretCannon") => Math.max(...RECIPES[name].layers.flatMap(frequencies));
    expect(highest("tankCannon")).toBeGreaterThan(highest("turretCannon"));
    expect(recipeDuration(RECIPES.tankCannon)).toBeLessThan(recipeDuration(RECIPES.turretCannon));
    expect(recipeDuration(RECIPES.tankCannon)).toBeGreaterThan(recipeDuration(RECIPES.raiderGun));
  });

  it("lets a large explosion ring longer than a small one, and a cannon longer than a rifle", () => {
    expect(recipeDuration(RECIPES.largeExplosion)).toBeGreaterThan(recipeDuration(RECIPES.smallExplosion));
    expect(recipeDuration(RECIPES.turretCannon)).toBeGreaterThan(recipeDuration(RECIPES.rifle));
  });
});
