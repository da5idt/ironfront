import { describe, expect, it } from "vitest";
import { HELP_HINT, HELP_HINT_SECONDS, HELP_NOTES, HELP_SECTIONS, helpHint, helpScreen, KEY_HELP } from "./help";
import { ALL_KEY_CODES, keyAction } from "./keys";
import type { Rect } from "./layout";

const typeOf = (code: string) =>
  keyAction({ code, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false })?.type ?? null;

describe("the key list on the help screen", () => {
  it("has a line for every key in the key table", () => {
    const explained = new Set(KEY_HELP.flatMap((row) => row.codes));
    expect(ALL_KEY_CODES.filter((code) => !explained.has(code))).toEqual([]);
  });

  it("names no key the key table does not have", () => {
    expect(KEY_HELP.flatMap((row) => row.codes).filter((code) => typeOf(code) === null)).toEqual([]);
  });

  it("puts keys on one line only when they do the same kind of thing", () => {
    for (const row of KEY_HELP) {
      expect(row.codes.length).toBeGreaterThan(0);
      expect(new Set(row.codes.map(typeOf)).size, row.keys).toBe(1);
    }
  });

  it("shows a letter key as its letter", () => {
    for (const row of KEY_HELP) {
      for (const code of row.codes.filter((c) => c.startsWith("Key"))) {
        expect(row.keys, code).toContain(code.slice(3));
      }
    }
  });

  it("lists N and the comma with the other menu keys, in the order of the buttons they press", () => {
    const menu = KEY_HELP.find((row) => row.codes.includes("KeyN"))!;
    expect(menu.codes).toEqual(["KeyZ", "KeyX", "KeyC", "KeyV", "KeyB", "KeyN", "Comma"]);
    expect(menu.keys).toBe("Z X C V B N ,");
    expect(menu.codes.map((code) => keyAction({ code, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false }))).toEqual(
      menu.codes.map((_, index) => ({ type: "menuButton", index })),
    );
  });

  it("names the Control Group keys from the first group to the last", () => {
    expect(KEY_HELP.filter((row) => row.codes.includes("Digit1")).map((row) => row.keys)).toEqual(["1 to 9", "Shift + 1 to 9"]);
    expect(KEY_HELP.find((row) => row.codes.includes("Digit9"))?.codes).toHaveLength(9);
  });

  it("is shown beside what the mouse does", () => {
    expect(HELP_SECTIONS.map((section) => section.heading)).toEqual(["Keys", "Mouse"]);
    expect(HELP_SECTIONS[0]!.rows.map((row) => row.keys)).toEqual(KEY_HELP.map((row) => row.keys));
    expect(HELP_SECTIONS[1]!.rows.length).toBeGreaterThan(0);
  });
});

const inside = (inner: Rect, outer: Rect): boolean =>
  inner.x >= outer.x &&
  inner.y >= outer.y &&
  inner.x + inner.width <= outer.x + outer.width &&
  inner.y + inner.height <= outer.y + outer.height;

describe("the help screen's layout", () => {
  const SCREENS = [
    { width: 1366, height: 657 },
    { width: 1280, height: 800 },
    { width: 1024, height: 600 },
    { width: 800, height: 600 },
    { width: 1920, height: 1080 },
  ];

  it("fits its panel on the screen, with every line inside the panel", () => {
    for (const screen of SCREENS) {
      const help = helpScreen(screen);
      const whole = { x: 0, y: 0, width: screen.width, height: screen.height };
      expect(inside(help.panel, whole), `${screen.width}x${screen.height}`).toBe(true);
      for (const section of help.sections) {
        expect(inside(section.heading.rect, help.panel)).toBe(true);
        expect(section.rows.length).toBeGreaterThan(0);
        for (const row of section.rows) expect(inside(row.rect, help.panel), row.keys).toBe(true);
      }
      expect(help.fontPx).toBeGreaterThanOrEqual(11);
      expect(help.rowHeight).toBeGreaterThan(help.fontPx);
    }
  });

  it("says on the attack line that a Wall is only fired at when told to", () => {
    // A line of the mouse list and not a note of its own: the shortest window has no room for one more line.
    const attack = HELP_SECTIONS[1]!.rows.find((row) => row.keys === "Right-click an enemy")!;
    expect(attack.does).toMatch(/^Attack it\./);
    expect(attack.does).toMatch(/Wall/);
  });

  it("explains power in a note under the lists, inside the panel and clear of every line", () => {
    expect(HELP_NOTES.some((note) => /^Power: /.test(note) && /Power Plant/.test(note) && /suppl/.test(note) && /draw/.test(note))).toBe(true);
    for (const screen of SCREENS) {
      const help = helpScreen(screen);
      const at = `${screen.width}x${screen.height}`;
      expect(help.notes.map((note) => note.text), at).toEqual(HELP_NOTES);
      const lowest = Math.max(...help.sections.flatMap((s) => s.rows.map((row) => row.rect.y + row.rect.height)));
      help.notes.reduce((bottom, note) => {
        expect(inside(note.rect, help.panel), at).toBe(true);
        expect(note.rect.y, at).toBeGreaterThanOrEqual(bottom);
        expect(note.rect.height, at).toBeGreaterThan(help.fontPx);
        return note.rect.y + note.rect.height;
      }, lowest);
    }
  });

  it("says in a note what being short of power does", () => {
    expect(HELP_NOTES.some((note) => /Short of power/.test(note) && /half speed/.test(note) && /Turrets/.test(note))).toBe(true);
  });

  it("sets the two lists side by side on a wide screen", () => {
    const [keys, mouse] = helpScreen({ width: 1366, height: 657 }).sections;
    expect(mouse!.heading.rect.y).toBe(keys!.heading.rect.y);
    expect(mouse!.heading.rect.x).toBeGreaterThanOrEqual(keys!.heading.rect.x + keys!.heading.rect.width);
  });

  it("stacks them on a narrow one", () => {
    const [keys, mouse] = helpScreen({ width: 800, height: 600 }).sections;
    const lastKey = keys!.rows.at(-1)!.rect;
    expect(mouse!.heading.rect.x).toBe(keys!.heading.rect.x);
    expect(mouse!.heading.rect.y).toBeGreaterThanOrEqual(lastKey.y + lastKey.height);
  });

  it("lays the lines of a list out one under the other without overlap", () => {
    for (const section of helpScreen({ width: 1280, height: 800 }).sections) {
      section.rows.reduce((bottom, row) => {
        expect(row.rect.y).toBeGreaterThanOrEqual(bottom);
        return row.rect.y + row.rect.height;
      }, section.heading.rect.y + section.heading.rect.height);
    }
  });

  it("says how to close it", () => {
    expect(helpScreen({ width: 1280, height: 800 }).closeHint).toBe("H, Esc or a click closes this");
  });

  it("keeps its top on the screen when the window is too short for all of it", () => {
    const help = helpScreen({ width: 500, height: 200 });
    expect(help.panel.y).toBeGreaterThanOrEqual(0);
    expect(help.panel.x).toBeGreaterThanOrEqual(0);
  });
});

describe("the help hint", () => {
  it("names the help key", () => {
    expect(HELP_HINT).toBe("Press H for help");
  });

  it("shows for the first seconds of play, then goes", () => {
    expect(helpHint(0)).toBe(HELP_HINT);
    expect(helpHint(HELP_HINT_SECONDS - 0.1)).toBe(HELP_HINT);
    expect(helpHint(HELP_HINT_SECONDS)).toBeNull();
  });
});
