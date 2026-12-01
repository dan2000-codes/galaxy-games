# Galaxy Games

A library of space-themed browser games, built with **React**, **three.js** and **Vite**.

The home page shows every game as a card with a **live, shrunk-down copy of its start screen**. Click a card and that same game grows to fill the window. Press **Esc** or the game's library button and it shrinks back into its card.

It is a fully static, client-only app: **no server is needed**. Each game saves its own high scores and settings in the browser's `localStorage`.

| Game | What it is | Docs |
| --- | --- | --- |
| **Gem Cascade** | 3D match-3 puzzle across six sectors of deep space | [src/games/gem-cascade/README.md](src/games/gem-cascade/README.md) |
| **Space Ranger** | 3D space exploration and combat: chart 28 systems, survey planets, hunt pirates (more in less safe systems) | [src/games/space-ranger/README.md](src/games/space-ranger/README.md) |
| **Space Robots** | Retro arcade shooter: robot grids, swoops, a 3D vortex and a boss carrier (keyboard) | [src/games/space-robots/README.md](src/games/space-robots/README.md) |

## Running

```bash
npm install        # .npmrc sets legacy-peer-deps (works around an npm 8 resolver bug)
npm run dev        # development with hot reload (http://localhost:5173)
npm test           # unit tests
npm run typecheck
```

Links: `#/play/<game-id>` opens a game directly, e.g. `index.html#/play/space-robots`. The browser Back button returns to the library. Add `?debug` to the URL to expose Gem Cascade's store as `window.gameStore`.

> **Windows note:** run `npm test` from a terminal whose path starts with an uppercase `C:\`.
> A lowercase `c:\` cwd (common in VS Code) makes Vitest load twice and fail with
> `Cannot read properties of undefined (reading 'config')`.

## Building – no server required

| Command | Output | Use it for |
| --- | --- | --- |
| `npm run build` | `dist/index.html` | **One self-contained file** with every game, styles and fonts inlined (about 1.7 MB). Double-click it to play straight from disk, or send it to someone. |
| `npm run build:web` | `dist-web/` | Classic multi-file build for a static web host (GitHub Pages, Netlify, S3…). Each game is its own chunk, but it must be served over http(s). `npm run preview` serves it locally. |

Why two builds: browsers block separate script files on pages opened from `file://` (a CORS error). The default build avoids that by inlining everything into the one HTML file.

## Layout

```
index.html, src/main.tsx   Entry: shared fonts, then the shell
src/shell/                 The library (knows nothing about any particular game)
  types.ts                 GameProps / GameMeta: the contract every game implements
  games.ts                 The list of games: one line per game
  App.tsx                  Library + one GameWindow per game, Esc to exit, page title
  Library.tsx              Home page: header and game cards
  GameWindow.tsx           Hosts a game; scales it into its card, and animates grow / shrink
  useRoute.ts              Hash router (#/play/<id>), works from file://
  Starfield.tsx            2D-canvas star backdrop for the library
  shell.css                Shell styles (all classes and variables prefixed gg-)
src/games/<id>/            One folder per game, self-contained
  index.ts                 default export: the game component (receives GameProps)
  meta.ts                  title, tagline, description, tags, accent colour
```

### How the card preview and zoom work

Every game is always mounted at **full-window size**, in a fixed layer behind the library. While it is in the library, `GameWindow` applies `translate(...) scale(...)` so the layer lines up exactly with its card's transparent "screen". The card shows the real game, shrunk. Opening sets the transform back to `scale(1)` with a CSS transition, so the same game instance grows to fill the window and keeps its state. Closing reverses the transition.

Because the game always lays itself out at window size, no game needs special preview code. Games only need to:

- be **inert while `active` is false**: no sound, no keyboard. The shell already blocks clicks and focus with `inert`.
- **stop rendering while `visible` is false** (another game is open on top). The last frame stays on the canvas. For React Three Fiber, use `frameloop={visible ? 'always' : 'never'}`.
- **not measure themselves with `getBoundingClientRect()`** for sizing, since that includes the scale. Use `offsetWidth`/`offsetHeight`, or the window size. For React Three Fiber, use `<Canvas resize={{ offsetSize: true }}>`.
- **scope their CSS** under their own root class, and leave `html`/`body` to the shell.

### Adding a game

1. Create `src/games/<id>/` with `index.ts` (default-export a component taking `GameProps`) and `meta.ts`.
2. Add one line to `GAMES` in `src/shell/games.ts`.

Every game stays mounted to show its live preview. With many heavy games, consider switching the cards to static screenshots and mounting a game only when it opens.
