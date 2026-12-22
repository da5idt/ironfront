import { describe, expect, it } from "vitest";
import { BUILD_TABS } from "./buildTabs";
import {
  HELP_HINT,
  HELP_HINT_SECONDS,
  HELP_NOTES,
  HELP_SECTIONS,
  helpHint,
  helpKeyScroll,
  type HelpScreen,
  helpScreen,
  helpWheelScroll,
  KEY_HELP,
} from "./help";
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

  it("lists the menu keys Z to N in the order of the buttons they press, and no comma", () => {
    const menu = KEY_HELP.find((row) => row.codes.includes("KeyN"))!;
    expect(menu.codes).toEqual(["KeyZ", "KeyX", "KeyC", "KeyV", "KeyB", "KeyN"]);
    expect(menu.keys).toBe("Z X C V B N");
    expect(menu.does).toMatch(/on show/);
    expect(menu.codes.map((code) => keyAction({ code, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false }))).toEqual(
      menu.codes.map((_, index) => ({ type: "menuButton", index })),
    );
    expect(KEY_HELP.flatMap((row) => row.codes)).not.toContain("Comma");
    for (const row of KEY_HELP) expect(row.keys, row.does).not.toMatch(/,\s*$/);
  });

  it("names the Tab key and both build tabs on a line of its own", () => {
    const tab = KEY_HELP.filter((row) => row.codes.includes("Tab"));
    expect(tab).toHaveLength(1);
    expect(tab[0]!.codes).toEqual(["Tab"]);
    expect(tab[0]!.keys).toBe("Tab");
    for (const { name } of BUILD_TABS) expect(tab[0]!.does).toContain(name);
  });

  it("says the arrow keys scroll the help as well as the Map", () => {
    const arrows = KEY_HELP.find((row) => row.codes.includes("ArrowDown"))!;
    expect(arrows.does).toMatch(/Map/);
    expect(arrows.does).toMatch(/help/);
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
  /** Every line of the lists and every note, as rects. */
  const lines = (help: HelpScreen): Rect[] => [...help.sections.flatMap((s) => s.rows.map((row) => row.rect)), ...help.notes.map((n) => n.rect)];

  it("fits its panel on the screen at any size, with the title row and the body inside it", () => {
    for (const screen of [...SCREENS, { width: 640, height: 360 }]) {
      const help = helpScreen(screen, 0);
      const whole = { x: 0, y: 0, width: screen.width, height: screen.height };
      const at = `${screen.width}x${screen.height}`;
      expect(inside(help.panel, whole), at).toBe(true);
      expect(inside(help.titleRow, help.panel), at).toBe(true);
      expect(inside(help.body, help.panel), at).toBe(true);
      expect(help.body.y, at).toBeGreaterThanOrEqual(help.titleRow.y + help.titleRow.height);
      expect(help.body.height, at).toBeGreaterThan(0);
    }
  });

  it("shows every line at once, with nothing to scroll, at 1366x657, 1280x800 and wider", () => {
    for (const screen of SCREENS.filter((s) => s.width >= 1024)) {
      const help = helpScreen(screen, 0);
      const at = `${screen.width}x${screen.height}`;
      expect(help.maxScroll, at).toBe(0);
      expect(help.scrollBar, at).toBeNull();
      expect(help.scrollHint, at).toBeNull();
      for (const section of help.sections) {
        expect(inside(section.heading.rect, help.body), at).toBe(true);
        expect(section.rows.length).toBeGreaterThan(0);
        for (const row of section.rows) expect(inside(row.rect, help.body), `${at} ${row.keys}`).toBe(true);
      }
      // Asking for a scroll where there is none changes nothing.
      expect(helpScreen(screen, 500)).toEqual(help);
    }
  });

  it("keeps its text at a size that reads, whatever the window", () => {
    for (const screen of SCREENS) {
      const help = helpScreen(screen, 0);
      expect(help.fontPx).toBeGreaterThanOrEqual(13);
      expect(help.rowHeight).toBeGreaterThan(help.fontPx);
    }
  });

  describe("in a window too short for all of it (800x600)", () => {
    const screen = { width: 800, height: 600 };
    const top = helpScreen(screen, 0);

    it("can be scrolled, says how, and shows a bar for where it is", () => {
      expect(top.maxScroll).toBeGreaterThan(0);
      expect(top.scroll).toBe(0);
      expect(top.scrollHint).toMatch(/[Ww]heel/);
      expect(top.scrollHint).toMatch(/arrow keys/);
      expect(top.scrollBar).not.toBeNull();
      expect(inside(top.scrollBar!, top.panel)).toBe(true);
      // The bar is clear of the lines it sits beside.
      expect(top.scrollBar!.x).toBeGreaterThanOrEqual(top.body.x + top.body.width);
    });

    it("starts at the top: the first heading and line show whole, the last note does not", () => {
      expect(inside(top.sections[0]!.heading.rect, top.body)).toBe(true);
      expect(inside(top.sections[0]!.rows[0]!.rect, top.body)).toBe(true);
      expect(inside(top.notes.at(-1)!.rect, top.body)).toBe(false);
    });

    it("ends with the last note whole at the foot of the body", () => {
      const end = helpScreen(screen, top.maxScroll);
      const last = end.notes.at(-1)!.rect;
      expect(inside(last, end.body)).toBe(true);
      expect(last.y + last.height).toBe(end.body.y + end.body.height);
      expect(inside(end.sections[0]!.rows[0]!.rect, end.body)).toBe(false);
    });

    it("moves every line up by what it is scrolled, and nothing else", () => {
      const moved = helpScreen(screen, 50);
      expect(moved.scroll).toBe(50);
      expect(lines(moved).map((r) => r.y)).toEqual(lines(top).map((r) => r.y - 50));
      expect(moved.sections.map((s) => s.heading.rect.y)).toEqual(top.sections.map((s) => s.heading.rect.y - 50));
      expect([moved.panel, moved.titleRow, moved.body]).toEqual([top.panel, top.titleRow, top.body]);
      expect(moved.scrollBar!.y).toBeGreaterThan(top.scrollBar!.y);
    });

    it("never scrolls past either end", () => {
      expect(helpScreen(screen, -40).scroll).toBe(0);
      expect(helpScreen(screen, top.maxScroll + 40).scroll).toBe(top.maxScroll);
      const end = helpScreen(screen, top.maxScroll);
      expect(end.scrollBar!.y + end.scrollBar!.height).toBeLessThanOrEqual(end.body.y + end.body.height);
      expect(top.scrollBar!.y).toBe(top.body.y);
    });

    it("reaches every line with the mouse wheel: each is whole inside the body at some notch on the way down", () => {
      const unseen = new Set(lines(top).map((_, i) => i));
      let scroll = 0;
      for (let notch = 0; notch < 50; notch++) {
        const help = helpScreen(screen, scroll);
        lines(help).forEach((rect, i) => inside(rect, help.body) && unseen.delete(i));
        // One notch of a wheel as Chromium reports it: 100 pixels down.
        const next = helpWheelScroll(screen, scroll, 100, 0);
        if (next === scroll) break;
        scroll = next;
      }
      expect(scroll).toBe(top.maxScroll);
      expect([...unseen]).toEqual([]);
      // And back up to the top.
      expect(helpWheelScroll(screen, scroll, -100_000, 0)).toBe(0);
    });

    it("reaches every line with the arrow keys, a few lines to a press", () => {
      const unseen = new Set(lines(top).map((_, i) => i));
      let scroll = 0;
      let presses = 0;
      for (; presses < 200; presses++) {
        const help = helpScreen(screen, scroll);
        lines(help).forEach((rect, i) => inside(rect, help.body) && unseen.delete(i));
        const next = helpKeyScroll(screen, scroll, 1);
        if (next === scroll) break;
        // Less than the body's height a press, so no line is jumped over.
        expect(next - scroll).toBeLessThan(help.body.height);
        expect(next - scroll).toBeGreaterThanOrEqual(Math.min(help.rowHeight, top.maxScroll - scroll));
        scroll = next;
      }
      expect(scroll).toBe(top.maxScroll);
      expect([...unseen]).toEqual([]);
      expect(presses).toBeLessThan(20);
      expect(helpKeyScroll(screen, scroll, -1)).toBeLessThan(scroll);
      expect(helpKeyScroll(screen, 0, -1)).toBe(0);
      // Left and right scroll nothing.
      expect(helpKeyScroll(screen, 40, 0)).toBe(40);
    });

    it("scrolls by lines or by the body's height when the wheel reports lines or pages", () => {
      expect(helpWheelScroll(screen, 0, 3, 1)).toBe(3 * top.rowHeight);
      expect(helpWheelScroll(screen, 0, 1, 2)).toBe(Math.min(top.maxScroll, top.body.height));
    });
  });

  it("says on the attack line that a Wall is only fired at when told to", () => {
    const attack = HELP_SECTIONS[1]!.rows.find((row) => row.keys === "Right-click an enemy")!;
    expect(attack.does).toMatch(/^Attack it\./);
    expect(attack.does).toMatch(/Wall/);
  });

  it("says how to lay Walls in a line, in the mouse list", () => {
    const line = HELP_SECTIONS[1]!.rows.filter((row) => /Wall/.test(row.keys) && /[Dd]rag/.test(row.keys));
    expect(line).toHaveLength(1);
    expect(line[0]!.does).toMatch(/line/);
  });

  it("explains prerequisites in a note: a locked button reads the Building it needs", () => {
    const note = HELP_NOTES.filter((text) => /^Prerequisites: /.test(text));
    expect(note).toHaveLength(1);
    expect(note[0]).toMatch(/Needs/);
    expect(note[0]).toMatch(/locked/);
    // Short enough to be read at full width in the narrowest window the game is laid out for.
    expect(note[0]!.length).toBeLessThanOrEqual(110);
  });

  it("explains power in a note under the lists, inside the panel and clear of every line", () => {
    expect(HELP_NOTES.some((note) => /^Power: /.test(note) && /Power Plant/.test(note) && /suppl/.test(note) && /draw/.test(note))).toBe(true);
    for (const screen of SCREENS) {
      // From the end, where the notes are in view whether or not the screen scrolls.
      const help = helpScreen(screen, Number.MAX_SAFE_INTEGER);
      const at = `${screen.width}x${screen.height}`;
      expect(help.notes.map((note) => note.text), at).toEqual(HELP_NOTES);
      const lowest = Math.max(...help.sections.flatMap((s) => s.rows.map((row) => row.rect.y + row.rect.height)));
      help.notes.reduce((bottom, note) => {
        expect(inside(note.rect, help.body), at).toBe(true);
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
    const [keys, mouse] = helpScreen({ width: 1366, height: 657 }, 0).sections;
    expect(mouse!.heading.rect.y).toBe(keys!.heading.rect.y);
    expect(mouse!.heading.rect.x).toBeGreaterThanOrEqual(keys!.heading.rect.x + keys!.heading.rect.width);
  });

  it("stacks them on a narrow one", () => {
    const [keys, mouse] = helpScreen({ width: 800, height: 600 }, 0).sections;
    const lastKey = keys!.rows.at(-1)!.rect;
    expect(mouse!.heading.rect.x).toBe(keys!.heading.rect.x);
    expect(mouse!.heading.rect.y).toBeGreaterThanOrEqual(lastKey.y + lastKey.height);
  });

  it("lays the lines of a list out one under the other without overlap", () => {
    for (const section of helpScreen({ width: 1280, height: 800 }, 0).sections) {
      section.rows.reduce((bottom, row) => {
        expect(row.rect.y).toBeGreaterThanOrEqual(bottom);
        return row.rect.y + row.rect.height;
      }, section.heading.rect.y + section.heading.rect.height);
    }
  });

  it("says how to close it", () => {
    expect(helpScreen({ width: 1280, height: 800 }, 0).closeHint).toBe("H, Esc or a click closes this");
  });

  it("keeps its top on the screen when the window is too short for all of it", () => {
    const help = helpScreen({ width: 500, height: 200 }, 0);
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
