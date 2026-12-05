# Galaxy Games

A library of space-themed browser games, built with **React**, **three.js** and **Vite**.

The home page is deliberately light: every game is a card with an **animated GIF of its start screen**, and no game code is downloaded until you click one. The game then loads and grows out of its card to fill the window. Press **Esc** or the game's library button and it shrinks back into its card (it stays loaded, so opening it again is instant and keeps its state). The cards are ordered by what you play: the game you played last comes first, then the rest by how often you've played them (remembered in the browser).

It is a fully static, client-only app: **no server is needed**. Each game saves its own high scores and settings in the browser's `localStorage`.

| Game | What it is | Docs |
| --- | --- | --- |
| **Gem Cascade** | 3D match-3 puzzle across six sectors of deep space | [src/games/gem-cascade/README.md](src/games/gem-cascade/README.md) |
| **Space Ranger** | 3D space exploration and combat: chart 28 systems, survey planets, hunt pirates (more in less safe systems) | [src/games/space-ranger/README.md](src/games/space-ranger/README.md) |
| **Space Robots** | Retro arcade shooter: robot grids, swoops, a 3D vortex and a boss carrier (keyboard) | [src/games/space-robots/README.md](src/games/space-robots/README.md) |
| **Space Shooter** | Vertical-scrolling shooter over enemy space bases: turrets, squadrons, bosses, weapon upgrades | [src/games/space-shooter/README.md](src/games/space-shooter/README.md) |
| **Star Ball** | 3D neon space pinball: ramps, planet missions, ball locks, Supernova multiball and a Galactic Core wizard mode | [src/games/star-ball/README.md](src/games/star-ball/README.md) |
| **Moon Rescue** | Drop through a rock belt, land on the moon and rescue stranded astronauts, then fight your way home through hatching aliens and dock with the mothership | [src/games/moon-rescue/README.md](src/games/moon-rescue/README.md) |

## Running

```bash
npm install        # .npmrc sets legacy-peer-deps (works around an npm 8 resolver bug)
npm run dev        # development with hot reload (http://localhost:5173)
npm test           # unit tests
npm run typecheck
```

### Tablets and phones

On a device with a touchscreen and no mouse or keyboard, the games show **on-screen controls**: a joystick and FIRE button in Space Robots (tap the screen to start), a flight stick plus Fire, Boost, Throttle, Roll and Target buttons in Space Ranger, drag-to-fly with auto-fire plus a BOMB button in Space Shooter, and left / right halves of the screen for the flippers in Star Ball (hold the right side to pull the plunger), and a stick (steer, thrust, dive) plus FIRE in Moon Rescue. Gem Cascade is played by tapping and dragging, so it needs none.

Detection follows the player: touching the screen turns the controls on, and pressing a key or moving a mouse turns them off. So a tablet with a keyboard attached, or a touchscreen laptop, uses whichever input you pick up.

Links: `#/play/<game-id>` opens a game directly, e.g. `index.html#/play/space-robots`. The browser Back button returns to the library. Add `?debug` to the URL to expose Gem Cascade's store as `window.gameStore`.

> **Windows note:** run `npm test` from a terminal whose path starts with an uppercase `C:\`.
> A lowercase `c:\` cwd (common in VS Code) makes Vitest load twice and fail with
> `Cannot read properties of undefined (reading 'config')`.

## Building – no server required

| Command | Output | Use it for |
| --- | --- | --- |
| `npm run build` | `docs/` | Multi-file build for a static web host (GitHub Pages serves `docs/`). The library page loads only the shell and the preview GIFs; each game is its own chunk, fetched when it is opened. Must be served over http(s); `npm run preview` serves it locally. |
| `npm run build:single` | `dist-single/index.html` | **One self-contained file** with every game, styles, fonts and previews inlined. Double-click it to play straight from disk, or send it to someone. Slower first load, since it contains everything. |

Why two builds: browsers block separate script files on pages opened from `file://` (a CORS error). The single-file build avoids that by inlining everything into the one HTML file, which also means it can't defer loading the games.

## Layout

```
index.html, src/main.tsx   Entry: shared fonts, then the shell
src/shell/                 The library (knows nothing about any particular game)
  types.ts                 GameProps / GameMeta: the contract every game implements
  games.ts                 The list of games: one line per game
  App.tsx                  Library + a GameWindow for each game opened so far, Esc to exit, page title
  Library.tsx              Home page: header and game cards (preview GIFs)
  playHistory.ts           Remembers plays; orders the cards (last played, then most played)
  GameWindow.tsx           Hosts an opened game; animates grow / shrink between card and full screen
  useRoute.ts              Hash router (#/play/<id>), works from file://
  Starfield.tsx            2D-canvas star backdrop for the library
  touch.ts                 Touch mode detection (useTouchMode): show on-screen controls or not
  TouchControls.tsx        Shared joystick and hold-button components for games' touch controls
  shell.css                Shell styles (all classes and variables prefixed gg-)
src/games/<id>/            One folder per game, self-contained
  index.ts                 default export: the game component (receives GameProps)
  meta.ts                  title, tagline, description, tags, accent colour, preview GIF
  preview.gif              animated card preview (480×300), recorded by `npm run previews`
scripts/capture-previews.mjs  Records the preview GIFs from the running dev server
```

### How loading and the zoom work

On the home page each card's screen is just an `<img>` of the game's `preview.gif`. Clicking it mounts that game's `GameWindow` for the first time, which `import()`s the game's code chunk. The window is a fixed, **full-window-size** layer: it starts with a `translate(...) scale(...)` that lines it up exactly with the card's screen, then transitions to `scale(1)`, so it grows to fill the window. While the code downloads, the window shows the same GIF with a "Loading" label, so the card simply appears to zoom up and come to life.

Closing reverses the transition, and the game stays mounted (paused) underneath its card, so it keeps its state. Games only need to:

- be **inert while `active` is false** (closed): no sound, no keyboard. The shell already blocks clicks and focus with `inert`.
- **stop rendering while `visible` is false** (shrunk back behind its card). For React Three Fiber, use `frameloop={visible ? 'always' : 'never'}`.
- **not measure themselves with `getBoundingClientRect()`** for sizing, since that includes the scale. Use `offsetWidth`/`offsetHeight`, or the window size. For React Three Fiber, use `<Canvas resize={{ offsetSize: true }}>`.
- **offer touch controls** if they need a keyboard: show them while `useTouchMode()` (src/shell/touch.ts) is true, built from `TouchStick` / `TouchButton` (src/shell/TouchControls.tsx).
- **scope their CSS** under their own root class, and leave `html`/`body` to the shell.

### Adding a game

1. Create `src/games/<id>/` with `index.ts` (default-export a component taking `GameProps`) and `meta.ts`.
2. Add one line to `GAMES` in `src/shell/games.ts`. Don't import anything from the game except `meta.ts`, or its code ends up in the home page's bundle.
3. Record its card preview: run `npm run dev`, then `npm run previews -- <id>` in another terminal. It opens the game in headless Chrome or Edge (set `BROWSER=<path>` if neither is found, and `URL=...` if the dev server isn't on port 5173), records ~3 seconds of the start screen and writes `src/games/<id>/preview.gif`. Re-run it whenever a start screen changes.
