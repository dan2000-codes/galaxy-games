# Gem Cascade

A 3D match-3 puzzle game set in deep space, part of [Galaxy Games](../../../README.md). Built with **React Three Fiber / Three.js** and **zustand**. Paths below are relative to this folder (`games/gem-cascade/`).

Swap adjacent gems to line up 3 or more. Make bigger matches to create special gems, chain cascades for score multipliers, and reach the target score before you run out of moves.

| Match | Creates | Effect when cleared |
| --- | --- | --- |
| 4 in a row (horizontal) | **Line H** (white stripes) | Clears its row |
| 4 in a row (vertical) | **Line V** | Clears its column |
| L / T shape | **Bomb** (orbit rings) | Clears a 3×3 area |
| 5 in a row | **Nova** (white orb) | Clears every gem of one colour |

Swapping a Nova with any gem clears all gems of that colour. Swapping two specials fires both.

**Obstacles:** *ice* sits under a cell and cracks when a gem there is matched (thick ice takes two hits). *Chained* gems can't be swapped; the first match or blast that hits them breaks the chain. Some boards have holes, and gems fall straight past them.

**Winning:** reach the target score **and** clear all ice. Leftover moves turn into specials and go off in a finale for bonus points.

## Saved data (localStorage)

Everything is stored under keys starting with `gem-cascade:`, per browser and per site (or per file, when opened from disk):

- `settings.v1`: 🔊 mute and 🎵 music/drone switches
- `progress.v1`: best score for each level, the furthest level unlocked, and the level to resume

The 🏆 button shows the high scores, lets you replay any unlocked level, and can reset everything. Storage is optional: in private mode, or if storage is blocked or full, the game still runs and simply forgets between visits. Saved data is validated on load, so old or corrupt values fall back to defaults. The code is in `storage/`, and the rules are unit-tested.

Add `?debug` to the URL to expose the store as `window.gameStore` for console experiments.

## Architecture

The code is split into layers, and each layer only depends on the ones above it:

```
config.ts            All tunables: board size, rules, timings, gem colours/shapes, visual settings
game/                PURE logic – no React, no Three.js, no timers (fully unit-tested)
  types.ts               Tile, Grid, Mask, IceGrid, Pos, ClearStep…
  board.ts               create, find matches, specials, chain reactions, locks, gravity (with holes), shuffle
  obstacles.ts           ice cracking
  levels.ts              level layouts drawn as ASCII art + parser
  layout.ts              grid ⇄ world coordinate mapping
store/gameStore.ts   zustand state machine: swap → clear → fall → cascade → win/lose (+ save/load)
storage/             localStorage: safe wrapper (storage.ts) + settings & high scores (saveData.ts)
fx/explosion.ts      Explosion power tiers (1–4) and burst timing (pure, unit-tested)
fx/fxBus.ts          Event bus for one-shot visual effects (bursts, rings, beams, shakes, popups)
audio/               All sound is synthesised live with WebAudio (no audio files)
  context.ts             shared audio graph: master + music buses, mute
  sfx.ts                 game sound effects
  music.ts               generative soundtrack that rises in key/tempo as moves run out
  ambience.ts            space ambience: drone, solar wind, distant pings in reverb
components/
  GameRoot.tsx           Game root (takes the shell's GameProps); lazy-loads the WebGL scene. Entry: index.ts, listing: meta.ts
  hud/Hud.tsx            Level / score (counts up) / moves / ice, callouts, end modal, theme CSS vars
  hud/ScoreSparks.tsx    DOM sparks that fly from cleared gems to the score bar
  hud/HighScores.tsx     High-score panel (best per level, replay unlocked levels, reset)
  three/GameScene.tsx    Full-window canvas, lights, reflections, bloom + distortion shockwaves
  three/Space.tsx        Deep-space gas, flying starfield (warps during cascades), shooting stars, gas giant
  three/Board.tsx        Tilt group, sci-fi panel backdrop, ice, gems; input via one invisible hit plane
  three/Gem.tsx          One piece: movement, squash, ripple spring, shine sweep, special decorations, chains
  three/spaceObjects.tsx The space objects drawn for each piece kind
  three/Effects.tsx      Pooled sparkles + gem shards, rings, beams, score popups, screen projection
  three/CameraRig.tsx    Fits the board below the HUD on any screen + screen shake
  three/sceneTime.ts     Shared THREE.Timer + useTick hook (use instead of useFrame / THREE.Clock)
```

### How a turn flows

1. `Board` turns a drag into `trySwap(a, b)`.
2. The store updates `grid` with the swapped tiles. Each `Gem` sees its new `row/col` and tweens there.
3. The store calls `resolveMatches()` (pure). The result lists cleared tiles, specials created, and blasts.
4. The store emits FX events, moves the cleared tiles to `clearing` (they play their pop animation), and adds score.
5. After `ANIM.clearMs`, `collapse()` drops tiles and spawns new ones above the board. `spawnFrom` tells new gems where to start.
6. After the fall finishes, the store checks for new matches and repeats from step 3 with a higher chain multiplier.

Gems are keyed by a stable `tile.id`, so React never remounts a gem that moves. It just animates. Effects run on pooled meshes, and nothing is allocated per frame.

### Common changes

- **Music**: the soundtrack is generated live in `audio/music.ts` (chords, arpeggio pattern, voices). Tempo, key rise and the "urgent" threshold are in `MUSIC` in `config.ts`.
- **Space backdrop**: star count, cruise/warp speed, shooting-star rate and the planet toggle are in `SPACE`. Ambience volume, drone pitch and ping rate are in `AMBIENCE` (both in `config.ts`). The ambience shares the music bus, so the 🎵 button toggles both; 🔊 mutes everything.
- **Board grid**: grid-line and rim glow are `gridGlow` / `rimGlow` in `VISUAL` (`config.ts`).
- **Piece look**: the six space objects (red planet, star, UFO, ringed planet, black hole, rocket) and the supernova are components in `three/spaceObjects.tsx`, with procedural canvas textures and small shaders. Each kind's name, colour and object are set in `GEMS`, and glow, halo and twinkle settings in `GEM_LOOK` (`config.ts`). To add a new object, add a `PieceShape` and a case in `SpaceObject`.
- **New level**: add an entry to `LEVELS` in `game/levels.ts`. Draw the layout as 8 strings of 8 characters (`.` hole, `o` cell, `i`/`I` ice, `L` locked gem, `K` locked gem on ice). A unit test checks that every level is valid and playable.
- **New theme**: add an entry to `THEMES` in `config.ts`. Levels cycle through the themes, or you can set `theme` on a level.
- **Balance / difficulty**: edit `RULES` and `BOARD` in `config.ts`, plus each level's moves and target in `levels.ts`.
- **Explosions**: every cleared piece cracks, then bursts into 3D chunks textured like itself. How big it gets depends on the power tier (match of 3 / 4 / 5 / 6+), and every per-tier value (chunks, fireball, rings, shake, zoom punch, colour fringing, slow-mo, edge flash, callouts) is in `EXPLOSION` in `config.ts`. The tier rules are in `fx/explosion.ts`.
- **Effect intensity**: edit `FX` (brightness) and `JUICE` (shards, ripple, tilt, shine, shockwave, motes) in `config.ts`. Effects run at half strength when the OS "reduce motion" setting is on.
- **Animation feel**: edit `ANIM` (timings, gravity) in `config.ts`. Logic and visuals both read these values.
- **New special gem**: add it to the `Special` type, return it from `specialForGroup`, define its area in `blastArea` (all in `board.ts`), then draw its decoration in `Gem.tsx` and its FX in `presentStep` in the store.
- **New effect**: add a variant to `FxEvent`, emit it from the store, and handle it in `Effects.tsx`.
