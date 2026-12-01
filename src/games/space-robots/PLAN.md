# Space Robots: Plan

A simple multi-stage space shooter that runs in the browser, built with **three.js**. It takes its game design from the early-80s Gorf style: one player ship, several short missions that each play differently, then a boss, and the loop repeats at a higher difficulty. Everything else is ours: the name, enemies, art, sound and levels. We copy the structure, not the game.

**Goal:** learn the full process of making an arcade game: the game loop, input, rendering, collision, game states, difficulty and polish. The code is kept small and readable on purpose.

---

## 1. Tech choices

| Choice | Pick | Why |
|---|---|---|
| Language | **TypeScript** | three.js is a JavaScript library. TypeScript adds classes, types and compile-time errors, so it feels familiar coming from C#. |
| Rendering | **three.js** (`three` npm package) | Handles WebGL for us. We use it mostly as a fast 2D renderer, and borrow real 3D in a couple of missions. |
| App framework | **Nuxt 4** (Vue 3, built on Vite) | Gives the game a real web-app home: pages and routes, Vue components for the HUD and menus, instant reload, and static site generation. The game logic itself stays plain TypeScript, separate from Vue. |
| Camera | `OrthographicCamera` sized to a 224×288 "virtual screen" (portrait, like an arcade cabinet) | 1 unit = 1 pixel, so positions and speeds are easy to reason about. |
| Art | Simple meshes first (`PlaneGeometry` + `MeshBasicMaterial` in solid colors), small pixel-art PNG textures later | No art skill needed to start. |
| Text / HUD | A Vue component layered over the canvas, reading a small reactive `hud` object the game writes to | Far simpler than drawing text inside WebGL, and the templates are easy to restyle. |
| Sound | Web Audio API with a few `.wav` files made in jsfxr | Small and built into the browser. |
| Saving | `localStorage` for the high score | One line of code. |
| Hosting | Any static host (GitHub Pages, Netlify, Azure Static Web Apps) | `npm run generate` produces a plain `.output/public/` folder. |

Setup (already done in this repo; shown for reference):
```powershell
npm create nuxt@latest SpaceRobots   # choose the minimal template
cd SpaceRobots
npm install three
npm install -D @types/three typescript vue-tsc
npm run dev
```

---

## 2. The game design (one page)

**Player:** a ship that moves left and right, plus a little up and down, in the bottom quarter of the screen. It has one shot on screen at a time. Firing again *cancels* the current shot and fires a new one. This rule rewards careful timing and is the signature feel of the genre.

**Mission loop:** 4 missions, then repeat with a higher rank after you beat the boss mission:

Mission 1
1. **Wall Defense:** a marching grid of robots drifts sideways and down. A thin barrier in an arc above the player soaks up enemy shots and slowly wears away, that flickers on an off randomly.  
2. The robots will initally be spawned from a commander ufo that flies across the top of the screen.  This commander will randoly appear and fly across the top.  If the command is destroyed it should award 500 points which should be displayed on the screen for 1 second.

Mission 2
2. **Swoop Squadron:** robots hover in a formation, then peel off and dive at the player along curved paths.
3. **Beam Drones:** a few slow robots charge up and fire a vertical beam. Dodge the beam, then shoot them before they fire again.  If a beam drone is desroyed it should award 500 points which should be displayed on the screen for 1 second.

Mission 3
4. **Vortex:** robots fly out of the center of the screen toward the player. This mission uses real depth (the z axis), so robots grow as they approach.

Boss mission
5. **Command Carrier (boss):** a big ship with a rotating shield ring. Shoot through gaps in the shield to hit its core.

**Rules:** 3 lives, an extra life at 10,000 points, a high score saved in the browser. After each full loop the rank goes up: robots get faster, shoot more often and take more hits.

---

## 3. Code structure

Keep it flat. No game engine, no ECS framework. Vue is only used around the edges (pages, HUD); the game code under `app/game/` doesn't depend on Vue except for the one `hud.ts` bridge.

```
SpaceRobots/
  nuxt.config.ts        // Nuxt settings (global CSS, page title)
  app/
    app.vue             // root: <NuxtPage />
    pages/
      index.vue         // "/"      title screen + game
      play/[[mission]].vue  // "/play" or "/play/3": skip the title, start at a mission (dev shortcut)
    components/
      GameScreen.vue    // canvas + HUD; starts/stops the game on mount/unmount
      GameHud.vue       // score, lives, title / intro / game-over text
    assets/css/main.css
    game/               // plain TypeScript game code
      start.ts          // creates renderer, scene, camera; runs the loop; returns stop()
      hud.ts            // reactive state the game writes and GameHud.vue reads
      Game.ts           // screen state machine: title → intro → play → game over
      Play.ts           // one game in progress: player, shots, score, lives, mission order
      Tuning.ts         // every speed, fire rate and score value in one place
      Starfield.ts
      core/
        Input.ts        // keyboard → left, right, up, down, fire, start
        Entity.ts       // base class + shared quad meshes + sweep()
        Collision.ts    // AABB overlap test
        Sound.ts        // generated sound effects (Web Audio)
        Util.ts         // clamp, lerp, random helpers
      entities/         // Player, Robot, Bullet, Block, Explosion, ScorePopup,
                        // Ufo, Barrier, BeamDrone, Carrier
      missions/
        Mission.ts      // abstract base class
        WallDefense.ts     // mission 1: commander drops the wall; flickering arc barrier
        SwoopSquadron.ts   // mission 2: swooping divers + beam drones
        Vortex.ts          // mission 3: real 3D with a perspective camera
        CommandCarrier.ts  // boss
  public/               // static assets served as-is (sprites, sounds later)
```

**Key ideas to learn here:**
- **Framework vs game loop:** Vue updates the page when data changes; the game redraws 60 times a second no matter what. Keep them apart: the game runs on its own loop, and only pushes a few values (score, lives, which screen) into Vue.
- **Client-only code:** Nuxt renders pages on the server first, where there's no `window` or WebGL. The game is wrapped in `<ClientOnly>` and started in `onMounted`, and stopped in `onBeforeUnmount` so leaving the page doesn't leak a running loop.
- **Game loop:** `requestAnimationFrame` calls us every frame. We run `update(dt)` at a fixed 60 steps per second (an accumulator loop), then call `renderer.render(scene, camera)` once. Updating changes state and rendering only draws. Never mix the two.
- **Delta time:** multiply movement by `dt` (seconds) so speed doesn't depend on the monitor's refresh rate.
- **Scene graph:** every entity owns a three.js `Mesh`. Spawning means `scene.add(mesh)`; despawning means `scene.remove(mesh)` plus disposing geometry and materials you no longer share. Leaking these is the most common three.js bug.
- **Shared resources:** create one geometry and one material per robot type and reuse them for every robot. This keeps the game fast.
- **State machine:** screens (Title → Intro → Play → GameOver) and missions are just states with enter, update and exit.
- **Entity lists:** plain arrays. Remove dead entities *after* the update pass, never while looping over the array.

---

## 4. Milestones

Each milestone ends with something you can run in the browser. Commit after each one.

### M0: Canvas and camera (½ day)
- Create the Nuxt project, a game component, and the three.js renderer. Set up an orthographic camera covering 224×288 units, letterboxed and scaled to fit the browser window. Clear to black.
- Turn on `renderer.setPixelRatio` and nearest-neighbor texture filtering for crisp pixels.
- *Learn:* the renderer, scene and camera trio, and handling window resize.

### M1: Player ship (½ day)
- Write `Input.ts` (track keys held from `keydown`/`keyup`) and `Player.ts`. Move with the arrow keys and clamp the ship to its zone.
- Write the fixed-timestep loop in `Game.ts`.
- *Learn:* input polling, delta time, keeping objects inside bounds.

### M2: Shooting (½ day)
- Add `Bullet.ts` with the one-shot rule (fire again cancels the old shot). Bullets die when they leave the screen.
- *Learn:* spawning and despawning meshes, the "remove after update" pattern.

### M3: First robots and collision (1 day)
- Build a static grid of `Robot`s, add AABB collision between bullets and robots, plus explosions (a few small quads flying outward), score and the Vue HUD.
- *Learn:* collision detection, simple particle effects, mixing Vue components with WebGL.

### M4: Mission 1, Wall Defense, playable (1 day)
- March the grid side to side and step it down at each edge. Robots fire at random, the barrier (a row of small blocks) wears away, the player can die, and you have lives.
- Pull the logic into the `Mission` base class.
- *Learn:* formation movement (move a parent `Group` so all robots move together), enemy AI timing, death and respawn with brief invincibility (blink the mesh).

### M5: Screens and the full game flow (½ day)
- Add the Title, Mission Intro, Play and Game Over screens, plus a high score in `localStorage`.
- *Learn:* the screen state machine, cleaning up a scene between states.

**At this point you have a complete, small game. Everything after this is extra content.**

### M6: Mission 2, Swoop Squadron (1 day)
- Robots follow curved paths using three.js's `QuadraticBezierCurve3` (`curve.getPoint(t)`): from the formation slot, past the player, and back to the top.
- *Learn:* path following, aiming at the player (`target.clone().sub(pos).normalize()`).

### M7: Mission 3, Beam Drones (½ day)
- A charge-then-fire timer with a visible warning glow (fade the material's opacity in) before the beam, and a tall beam hitbox.
- *Learn:* telegraphing attacks, which is the core of fair difficulty.

### M8: Mission 4, Vortex (1 day)
- Switch to a `PerspectiveCamera` for this mission only. Robots spawn far away (large negative z) near the center and spiral toward the player (`angle += w*dt; z += v*dt`). When a robot reaches the player's depth, check collision in screen space.
- *Learn:* the difference between orthographic and perspective cameras, polar coordinates, real 3D depth.

### M9: Mission 5, Command Carrier boss (1 day)
- The shield is a ring of segment meshes inside a `Group` that rotates. Each segment can be destroyed, and the core can only be hit through a gap. The boss also fires spreads of shots.
- *Learn:* parent/child transforms (`getWorldPosition` for hit tests on rotating parts), how boss fights are built.

### M10: Loop, difficulty and polish (1 day)
- Add a `rank` value after each loop that scales speed, fire rate and HP from a single difficulty table in `Tuning.ts`.
- Sound effects, a short camera shake on death, a scrolling starfield (`THREE.Points`), gamepad support (`navigator.getGamepads()`).
- Publish with `npm run generate` to a static host.
- *Learn:* tuning, "juice" (the small effects that make a game feel good), and shipping.

**Total: roughly 9–10 focused days.**

---

## 5. Keep-it-simple rules

1. **Placeholder art first.** Use colored rectangles until a mission plays well.
2. **One file per idea.** If a class gets past ~200 lines, split it.
3. **Tunable numbers live in one place:** `Tuning.ts`.
4. **No libraries beyond three.js.** No physics engine, no UI framework, no state library.
5. **Dispose what you remove.** Every mission's `dispose()` removes its meshes from the scene.
6. **Playtest after every milestone.** Ask: is it fun, is it fair, can I see why I died?

---

## 6. Stretch ideas (after M10)
- Attract mode (a demo that plays itself on the title screen) using a simple AI for the player.
- High score table with 3-letter initials.
- A CRT scanline effect using three.js post-processing (`EffectComposer` + a custom `ShaderPass`).
- Touch controls for phones.
- Swap flat quads for low-poly 3D robot models (`GLTFLoader`) while keeping the same top-down gameplay.

---

## 7. References for learning
- three.js manual (start with "Fundamentals" and "Responsive Design"): https://threejs.org/manual/
- three.js examples: https://threejs.org/examples/
- Nuxt docs (start with "Directory Structure" and "Rendering Modes"): https://nuxt.com/docs
- Vue guide (Reactivity Fundamentals, Lifecycle Hooks): https://vuejs.org/guide/
- *Game Programming Patterns* by Robert Nystrom (free online), especially the Game Loop, Update Method and State chapters.
- jsfxr (browser tool) for retro sound effects.
