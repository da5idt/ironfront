---
name: verify
description: Play the built game in headless Chromium to see a change working. Use after any change under src/client, when reviewing one, or when asked to check, run or screenshot the game.
---

Tests show the rules hold; only the running game shows that a button can be reached, a hint fits, or a key does what the help says. `CODING_STANDARDS.md` asks for this run on every change under `src/client`, from the builder and again from the reviewer.

## Run it

```
node .claude/skills/verify/play.mjs --out <folder outside the repo> --name <ticket or PR> --keys h,Escape,Tab
```

It builds the game, serves the build, opens it at 1366x657 and 1280x800 (the two sizes the layout is held to), presses each key in turn, saves a screenshot after every step, and exits 1 on any console error or uncaught exception. `--sizes 800x600,1366x657` changes the sizes, `--no-build` reuses `dist/`, `--wait <ms>` changes the pause before each screenshot.

Keys use Playwright's names (`h`, `Escape`, `Tab`, `Delete`, `ArrowLeft`, `Shift+1`). For clicks, drags or playing on, pass `--steps <file.mjs>`; keep that file outside the repo too:

```js
export default async function ({ page, shot, size }) {
  await page.mouse.click(60, 280);        // a build button in the side panel
  await shot("refinery-chosen");
  await page.waitForTimeout(20_000);      // let the Match run
  await shot("after-20s");
}
```

Playwright comes with the cloud container, not with `npm ci`, which is why this is not part of `npm run check`.

## Then look

The script only catches console errors. Read every screenshot it saved and check what the change claims:

- Press every menu button and key the change touches, and see each one do its job.
- At both sizes: nothing cut off or overlapping, every button shows its hint line, the sound strip is whole.
- A key the change adds has its line in the help (H) and its row in `public/docs/how-to-play.html`.
- A change to how a Match starts, ends or alerts is played to Victory or defeat, not just to the first screen.

## Report

Say what you pressed, what you saw, and where the screenshots are. A run you did not look at is not a verification: if a screenshot does not show the change working, say so.
