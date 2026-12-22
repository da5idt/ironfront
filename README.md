# Ironfront

A personal real-time strategy game inspired by the classic base-building RTS games of the 1990s: gather resources, build a base, train units, and outmaneuver your opponent.

This is a hobby project for personal use. It is an original game and is not affiliated with or endorsed by any existing game or publisher.

## Play it

Play the latest build in the browser: https://da5idt.github.io/ironfront/

Every merge to `main` is published there by the `pages` workflow. Nothing leaves your machine while you play.

## Docs

https://da5idt.github.io/ironfront/docs/ explains the game, how to play it, the roadmap and how it was built, and has an interactive map of the code. The pages are plain HTML in `public/docs/`. Three of them are written before each deploy and are not committed: the code map (drawn from `src/`), Units and Buildings (read from the tuning numbers) and the changelog (read from git history). Run `npm run docs:generate` once to see them under `npm run dev` at `/docs/index.html`.

## Status

Playable: gather ore, build a base, train Infantry and vehicles (Tanks and Rocket Gunners among them, with Medics, Mechanics and Troop Carriers in support), keep the base in Power, close it in with Walls, Sell what you no longer need, and fight the Computer Opponent on one Map. `docs/retros/` and the issues track what comes next.

## Play it locally

Needs Node 22 (see `.nvmrc`).

```sh
npm ci
npm run dev        # opens the game at http://localhost:5173
```

Scroll with the arrow keys or by moving the mouse to the screen edge. Press H in the game for a list of every key.

## Develop

```sh
npm test           # Vitest, no browser needed
npm run typecheck  # TypeScript strict
npm run build      # production build into dist/
```

Game rules live in `src/sim` and are tested through its public seam (`src/sim/index.ts`): create a Match, issue Commands, advance Ticks, read a Player's view. Drawing and input live in `src/client`. See `GLOSSARY.md` and `docs/adr/` for the vocabulary and design decisions.

## License

[MIT](LICENSE) © 2026 David Traynham
