# Space Robots

A small retro arcade shooter, part of [Galaxy Games](../../../README.md). Built with three.js and TypeScript.
See [PLAN.md](PLAN.md) for the roadmap. Paths below are relative to this folder (`src/games/space-robots/`).

## Missions

| # | Mission | What happens |
|---|---|---|
| 1 | Wall Defense | A commander saucer drops a robot grid that marches down. The arc barrier soaks up shots but flickers off at random. Shoot the commander when it returns for 500. |
| 2 | Swoop Squadron | Robots dive at you along curves (double points mid-dive). Beam drones glow, then fire a beam straight down: 500 each. The commander drops two drones a few seconds in; each has three guard ships that block shots and dive at you if their drone dies. |
| 3 | Vortex | Robots spiral out of a 3D tunnel, then dive at you. Hit them early for more points. |
| Boss | Command Carrier | Dodge its paired fireballs and shot spreads. Break through the cyan outer shield and the red inner shield (they spin opposite ways) to hit the yellow core. Beating it raises the rank and starts the loop again. |

## Controls

Arrow keys (or WASD) to move. Space (or Z) to fire. Enter to start. Esc (or the ⌂ LIBRARY button) returns to the library.
You get one shot on screen at a time, and firing again cancels it. The high score is saved in localStorage (`spaceRobots.hiScore`).

## Where things are

| Path | What it does |
|---|---|
| `index.ts`, `meta.ts` | Entry point and library listing for the Galaxy Games shell |
| `SpaceRobotsGame.tsx` | React component: canvas + HUD + library button. Starts the engine on mount, stops it on unmount |
| `space-robots.css` | Styles, all scoped under `.space-robots` |
| `engine/start.ts` | three.js setup, window scaling, fixed-timestep game loop, `setActive` (keyboard + sound only while open; a game in progress pauses while it's a library preview) |
| `engine/hud.ts` | HUD state the engine writes to; the React HUD subscribes to it |
| `engine/Game.ts` | Screen state machine: title → intro → play → game over |
| `engine/Play.ts` | One game in progress: player, shots, score, lives, mission order |
| `engine/missions/` | `Mission` base class and the four missions |
| `engine/entities/` | Player, Robot, Bullet, Block, Explosion, ScorePopup, Ufo, Barrier, BeamDrone, Carrier |
| `engine/core/` | Input, collision, generated sound effects, robot voice, shared meshes, math helpers |
| `engine/Tuning.ts` | Every speed, timing and score value |

The engine is plain TypeScript and three.js with no framework, so it was moved over unchanged from the
original Nuxt version except for `hud.ts` (Vue `reactive()` → a tiny subscribable store) and `start.ts` (`setActive`).
