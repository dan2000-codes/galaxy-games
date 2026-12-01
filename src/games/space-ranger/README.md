# Space Ranger

A 3D space exploration and combat game, part of [Galaxy Games](../../../README.md). Built with three.js, React and zustand. Paths below are relative to this folder (`src/games/space-ranger/`).

Fly a ranger ship around a galaxy of 28 star systems. Chart new systems, survey planets and hunt pirates. Each system has a **safety rating**, and it decides how many pirates you'll meet:

| Safety | Pirates per visit | Pirate toughness | Bounty |
| --- | --- | --- | --- |
| Secure | 0–1 | 30 hull | ×1 |
| Patrolled | 2–3 | 40 hull | ×1.2 |
| Lawless | 4–6 | 55 hull | ×1.5 |
| Anarchy | 7–10 | 70 hull | ×2 |

The galaxy is generated from a fixed seed, so it is the same for everyone. You start in the secure core, and danger grows toward the rim.

## How to play

- **Earn credits:** destroy pirates (bounty), clear every pirate from a system (bonus), chart a new system (+150 cr), and survey a planet by flying close to it (+250 cr).
- **Spend credits** at a station (fly slowly into the green bay and press **F**) on fuel, hull repairs and upgrades: lasers, shields and a bigger fuel tank (longer jumps).
- **Travel:** open the galaxy map (**M**), pick a system and **Jump**. A jump costs fuel equal to the distance. Pirates within 3,000 units **mass-lock** the hyperdrive.
- **Dying:** insurance rebuilds your ship at the last station you docked at, minus 25% of your credits.
- **Never stranded:** if you are broke and can't reach any system, the station gives you just enough fuel for the nearest jump.

| Control | Action |
| --- | --- |
| Mouse | Steer: the further from the centre, the faster you turn |
| Click / Space | Fire. Bolts bend slightly toward the yellow lead pip when you're close to it |
| W / S | Throttle |
| A / D (or Q / E) | Roll |
| Shift | Boost (×3.5 speed) |
| Arrows | Keyboard pitch / yaw |
| T | Next target |
| M | Galaxy map. Flight pauses while it's open |
| F | Dock |
| H | Help. Pauses |
| Esc | Back to the library |

Progress (credits, location, upgrades, charted systems, surveyed planets) is saved in localStorage under `space-ranger:pilot.v1`, and the sound setting under `space-ranger:settings.v1`.

## Where things are

| Path | What it does |
| --- | --- |
| `index.ts`, `meta.ts` | Entry point and library listing for the shell |
| `config.ts` | **Every tunable:** galaxy size, safety levels (pirate counts, toughness, bounties), ship handling, pirate AI, prices, upgrades, ranks |
| `logic/` | Pure rules, unit-tested in `logic.test.ts` |
| `logic/galaxy.ts` | Deterministic galaxy generation (always fully reachable), names, planets, `rollPirates` |
| `logic/pilot.ts` | The career and every rule that changes it: bounties, discovery, surveys, refuel, repair, upgrades, respawn, save validation |
| `logic/saveData.ts` | localStorage load/save (never throws) |
| `store.ts` | zustand store the engine writes and the React UI reads (HUD snapshot ~10×/s, messages, map/help state) |
| `engine/Engine.ts` | Renderer, game loop and state machine (title → flight ⇄ docked, hyperspace, dead), combat, docking, jumps |
| `engine/entities.ts` | Player flight model, pirate AI (patrol → attack → evade / flee), steering and lead helpers |
| `engine/SystemWorld.ts` | Builds a star system: sun, planets, station, nebula sky |
| `engine/models.ts`, `engine/textures.ts` | Ships, station, planets, sun and stars from primitives; seeded procedural planet, ring and sky textures |
| `engine/effects.ts` | Pooled laser bolts with swept hit tests, explosions, speed dust, hyperspace tunnel |
| `engine/Overlay.ts` | 2D canvas overlay: crosshair, steering cursor, target brackets, lead pip, edge arrows, waypoints, radar |
| `engine/Input.ts`, `engine/audio.ts` | Keyboard/mouse (attached only while the game is open) and synthesised sound |
| `ui/` | React: flight HUD, galaxy map, station services, title, death and help panels |

### Common changes

- **More or fewer pirates:** `SECURITY[n].pirates` in `config.ts`.
- **Harder pirates:** `PIRATE` (speed, turn rate, fire rate, accuracy, damage) and `SECURITY[n].pirateHull`.
- **Ship handling:** `SHIP`.
- **Bigger galaxy:** `GALAXY.systems`, `width` and `height`. Every system stays reachable: the generator grows the galaxy within `connectRange` of existing stars.
- **New upgrade tier:** add an entry to the arrays in `UPGRADES`.
