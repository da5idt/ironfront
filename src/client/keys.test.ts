import { describe, expect, it } from "vitest";
import { LONGEST_TAB } from "./buildTabs";
import {
  ALL_KEY_CODES,
  backAction,
  heldScroll,
  HELP_KEY_LABEL,
  keyAction,
  type KeyPress,
  menuKeyLabel,
  TAB_KEY_LABEL,
  worksUnderHelp,
  worksUnderScreen,
} from "./keys";

/** A key press as the browser reports it: the fields of a DOM KeyboardEvent that keys.ts reads (code and the modifier flags). */
function press(code: string, held: Partial<KeyPress> = {}): KeyPress {
  return { code, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...held };
}

describe("menu keys", () => {
  it("Z, X, C, V and B press the side panel's buttons from the top", () => {
    expect(["KeyZ", "KeyX", "KeyC", "KeyV", "KeyB"].map((code) => keyAction(press(code)))).toEqual([
      { type: "menuButton", index: 0 },
      { type: "menuButton", index: 1 },
      { type: "menuButton", index: 2 },
      { type: "menuButton", index: 3 },
      { type: "menuButton", index: 4 },
    ]);
  });

  it("are shown as their letters on the buttons a key reaches, and on no button past them", () => {
    expect([0, 1, 2, 3, 4, 5].map(menuKeyLabel)).toEqual(["Z", "X", "C", "V", "B", "N"]);
    expect(menuKeyLabel(6)).toBeNull();
    expect(menuKeyLabel(ALL_KEY_CODES.filter((code) => keyAction(press(code))?.type === "menuButton").length)).toBeNull();
  });

  it("N presses the sixth button", () => {
    expect(keyAction(press("KeyN"))).toEqual({ type: "menuButton", index: 5 });
  });

  it("the comma key is no longer a menu key, nor any key at all", () => {
    expect(keyAction(press("Comma"))).toBeNull();
    expect(ALL_KEY_CODES).not.toContain("Comma");
    // M, the key before it on the row, is mute and stays so.
    expect(keyAction(press("KeyM"))).toEqual({ type: "muteAll" });
  });

  it("reach every button of the longest build tab", () => {
    expect(Array.from({ length: LONGEST_TAB }, (_, index) => menuKeyLabel(index))).not.toContain(null);
  });

  it("number keys 1 to 4 no longer press buttons", () => {
    for (const code of ["Digit1", "Digit2", "Digit3", "Digit4", "Numpad1", "Numpad4"]) {
      expect(keyAction(press(code))?.type).not.toBe("menuButton");
    }
  });
});

describe("Control Group keys", () => {
  it("a number from 1 to 9 on the top row selects that group", () => {
    expect(keyAction(press("Digit1"))).toEqual({ type: "controlGroup", group: 1, save: false });
    expect(keyAction(press("Digit9"))).toEqual({ type: "controlGroup", group: 9, save: false });
  });

  it("the number pad has no group keys, as Shift cannot be told from no Shift there", () => {
    expect(keyAction(press("Numpad5"))).toBeNull();
    expect(keyAction(press("Numpad5", { shiftKey: true }))).toBeNull();
  });

  it("Shift with the number saves the group", () => {
    expect(keyAction(press("Digit3", { shiftKey: true }))).toEqual({ type: "controlGroup", group: 3, save: true });
  });

  it("0 is not a group", () => {
    expect(keyAction(press("Digit0"))).toBeNull();
    expect(keyAction(press("Numpad0"))).toBeNull();
  });

  it("Ctrl, Cmd and Alt with a number are left to the browser, with or without Shift", () => {
    for (const held of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
      expect(keyAction(press("Digit1", held))).toBeNull();
      expect(keyAction(press("Digit1", { ...held, shiftKey: true }))).toBeNull();
    }
  });
});

describe("Command keys", () => {
  it("A arms an Attack-move and S stops the selected Units", () => {
    expect(keyAction(press("KeyA"))).toEqual({ type: "attackMove" });
    expect(keyAction(press("KeyS"))).toEqual({ type: "stop" });
  });

  it("do nothing under a Victory, defeat or Paused screen", () => {
    expect(worksUnderScreen({ type: "attackMove" })).toBe(false);
    expect(worksUnderScreen({ type: "stop" })).toBe(false);
  });

  it("U Unloads the selected Troop Carriers, and does nothing under a screen", () => {
    expect(keyAction(press("KeyU"))).toEqual({ type: "unload" });
    expect(worksUnderScreen({ type: "unload" })).toBe(false);
  });

  it("Delete and Backspace sell the selected Building, and do nothing under a screen or the help screen", () => {
    expect(keyAction(press("Delete"))).toEqual({ type: "sell" });
    // The key marked delete on a Mac laptop.
    expect(keyAction(press("Backspace"))).toEqual({ type: "sell" });
    expect(worksUnderScreen({ type: "sell" })).toBe(false);
    expect(worksUnderHelp({ type: "sell" })).toBe(false);
  });

  it("U is left to the browser with Ctrl, Cmd or Alt, where Ctrl+U shows the page's source", () => {
    for (const held of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
      expect(keyAction(press("KeyU", held))).toBeNull();
    }
  });

});

describe("zoom keys", () => {
  it("+ zooms in and - zooms out, on the main keys and the number pad", () => {
    expect(keyAction(press("Equal"))).toEqual({ type: "zoom", steps: 1 });
    expect(keyAction(press("Equal", { shiftKey: true }))).toEqual({ type: "zoom", steps: 1 });
    expect(keyAction(press("NumpadAdd"))).toEqual({ type: "zoom", steps: 1 });
    expect(keyAction(press("Minus"))).toEqual({ type: "zoom", steps: -1 });
    expect(keyAction(press("NumpadSubtract"))).toEqual({ type: "zoom", steps: -1 });
  });

  it("are left to the browser's own zoom with Ctrl or Cmd, and do nothing under a screen", () => {
    expect(keyAction(press("Equal", { ctrlKey: true }))).toBeNull();
    expect(keyAction(press("Minus", { metaKey: true }))).toBeNull();
    expect(worksUnderScreen({ type: "zoom", steps: 1 })).toBe(false);
  });
});

describe("pause, mute and Escape", () => {
  it("P pauses, M mutes and Escape goes back", () => {
    expect(keyAction(press("KeyP"))).toEqual({ type: "togglePause" });
    expect(keyAction(press("KeyM"))).toEqual({ type: "muteAll" });
    expect(keyAction(press("Escape"))).toEqual({ type: "back" });
  });

  it("Escape leaves placement mode when placing, cancels an armed Attack-move, and toggles pause otherwise", () => {
    expect(backAction(false, true, false)).toBe("cancelPlacement");
    expect(backAction(false, false, true)).toBe("cancelAttackMove");
    expect(backAction(false, false, false)).toBe("togglePause");
  });

  it("Escape closes the help screen before anything else", () => {
    expect(backAction(true, true, true)).toBe("closeHelp");
    expect(backAction(true, false, false)).toBe("closeHelp");
  });
});

describe("the help key", () => {
  const actionOf = (code: string) => keyAction(press(code))!;

  it("H shows or hides the help screen, and is named H on screen", () => {
    expect(keyAction(press("KeyH"))).toEqual({ type: "toggleHelp" });
    expect(HELP_KEY_LABEL).toBe("H");
  });

  it("is left to the browser with Ctrl, Cmd or Alt, where Ctrl+H opens the history", () => {
    for (const held of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
      expect(keyAction(press("KeyH", held))).toBeNull();
    }
  });

  it("works under a Victory, defeat or Paused screen", () => {
    expect(worksUnderScreen(actionOf("KeyH"))).toBe(true);
  });

  it("with the help screen open, only closing it, mute and the arrow keys that scroll it work", () => {
    const working = ["KeyH", "Escape", "KeyM", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"];
    for (const code of working) expect(worksUnderHelp(actionOf(code)), code).toBe(true);
    const others = ALL_KEY_CODES.filter((code) => !working.includes(code));
    expect(others.length).toBeGreaterThan(0);
    for (const code of others) expect(worksUnderHelp(actionOf(code)), code).toBe(false);
  });
});

describe("the Tab key", () => {
  it("shows the next build tab", () => {
    expect(keyAction(press("Tab"))).toEqual({ type: "switchTab" });
    // Shift with it steps the other way in a browser; with two tabs that is the same tab.
    expect(keyAction(press("Tab", { shiftKey: true }))).toEqual({ type: "switchTab" });
  });

  it("is named on the tab row as it is on the keyboard", () => {
    expect(TAB_KEY_LABEL).toBe("Tab");
  });

  it("is left to the browser with Ctrl, Cmd or Alt, where it changes the browser's own tab or window", () => {
    for (const held of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
      expect(keyAction(press("Tab", held))).toBeNull();
    }
  });

  it("does nothing under a Victory, defeat or Paused screen, nor with the help screen open", () => {
    expect(worksUnderScreen({ type: "switchTab" })).toBe(false);
    expect(worksUnderHelp({ type: "switchTab" })).toBe(false);
  });
});

describe("keys the browser owns", () => {
  it("do nothing with Ctrl, Cmd or Alt held", () => {
    for (const code of ["KeyZ", "KeyP", "KeyM", "Escape", "ArrowLeft", "Digit2"]) {
      expect(keyAction(press(code, { ctrlKey: true }))).toBeNull();
      expect(keyAction(press(code, { metaKey: true }))).toBeNull();
      expect(keyAction(press(code, { altKey: true }))).toBeNull();
    }
  });
});

describe("under a Victory, defeat or Paused screen", () => {
  const actionOf = (code: string, held: Partial<KeyPress> = {}) => keyAction(press(code, held))!;

  it("menu keys and Control Group keys do nothing", () => {
    expect(worksUnderScreen(actionOf("KeyZ"))).toBe(false);
    expect(worksUnderScreen(actionOf("Digit1"))).toBe(false);
    expect(worksUnderScreen(actionOf("Digit1", { shiftKey: true }))).toBe(false);
  });

  it("pause, Escape, mute and scrolling still work", () => {
    for (const code of ["KeyP", "Escape", "KeyM", "ArrowUp"]) expect(worksUnderScreen(actionOf(code))).toBe(true);
  });
});

describe("keys with no job", () => {
  it("W, D and unknown keys do nothing", () => {
    for (const code of ["KeyW", "KeyD", "KeyQ", "Digit0", "Comma"]) {
      expect(keyAction(press(code))).toBeNull();
    }
  });
});

describe("scrolling with held keys", () => {
  it("arrow keys scroll", () => {
    expect(heldScroll(new Set(["ArrowRight"]))).toEqual({ dx: 1, dy: 0 });
    expect(heldScroll(new Set(["ArrowUp", "ArrowLeft"]))).toEqual({ dx: -1, dy: -1 });
    expect(heldScroll(new Set(["ArrowLeft", "ArrowRight"]))).toEqual({ dx: 0, dy: 0 });
    expect(heldScroll(new Set(["ArrowDown"]))).toEqual({ dx: 0, dy: 1 });
  });

  it("W, A, S and D do not", () => {
    expect(heldScroll(new Set(["KeyW", "KeyA", "KeyS", "KeyD"]))).toEqual({ dx: 0, dy: 0 });
  });
});
