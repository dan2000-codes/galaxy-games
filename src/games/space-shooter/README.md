# Space Shooter

A vertical-scrolling shooter. Fly low over three enemy space bases, destroying the turrets, silos, bunkers and generators bolted to them and the squadrons defending them, then the fortress waiting at the end of each base. After the third base the run loops, harder.

## Controls

| | Keyboard / mouse | Tablet / phone |
| --- | --- | --- |
| Fly | Arrows or WASD, or drag with the mouse | Drag anywhere: the ship moves with your finger, offset so your finger never covers it |
| Fire | Hold Space or Z (or the mouse button while dragging) | Fires automatically while your finger is down |
| Bomb | X or B | **BOMB** button |
| Pause | P, or the ❚❚ button | ❚❚ button |
| Start | Enter | Tap |

Touch mode comes from the shell (`useTouchMode`): the bomb button and the touch prompts appear on devices without a keyboard or mouse.

## Enemies

Each wave is tinted a slightly different colour from the one before it.

* **In the air**: darts (V formations and weaving columns), swoopers that curve in at you, zigzagging interceptors with twin guns, saucers circling in threes and firing rings, lancers that stop, aim (watch the warning line) and dash, gunships, slow heavy bombers dropping fans of bombs, mines that burst into bullets when destroyed, and cargo carriers full of power-ups.
* **On the base**: turrets and twin turrets, flak cannons (3-shot bursts), spinning 4-way emitters, heavy cannons firing big shells, missile silos, armoured bunkers (bullet rings), radar dishes (no guns, but worth medals) and generators (chain explosions, medals).
* **Bosses**: a fortress at the end of each base, with two cannons you can destroy (it gets angrier without them) and a core that cycles through bullet patterns, always with gaps wide enough to fly through.

## Power-ups

* **Weapon capsules** (dropped by the orange cargo carriers, and sometimes gunships and bunkers) cycle between **S**pread, **L**aser and **H**oming. Catching one switches to the weapon it shows and raises your power level (up to 5). Past level 5 it's worth 5,000 points.
  * **Spread**: more streams, fanning wider with each level.
  * **Laser**: a piercing beam that hits everything in its column; wider and stronger each level.
  * **Homing**: twin forward shots plus a volley of seeking missiles (one more per level).
* **O**: an option pod that flies beside you and fires too (up to 2).
* **B**: an extra bomb (up to 5). A bomb clears every enemy bullet, damages everything on screen and makes you briefly invulnerable.
* **Medals** (gold stars, from ground targets): 100, 200, 500, 1,000, 2,000, then 5,000 each, as long as you don't let one fall off the screen.

Losing a ship costs one power level and your option pods. An extra ship every 150,000 points.

## Code

```
SpaceShooterGame.tsx   React wrapper: canvas, buttons, the tablet bomb button
engine/
  start.ts             canvas sizing (2:3 virtual screen, letterboxed), fixed-step loop, handle for React
  Game.ts              the game: states, player, weapons, enemies, boss, pickups, HUD, screens
  level.ts             procedural stage layout: base tiles, ground targets, wave schedule (pure, tested)
  weapons.ts           weapon levels and pickups (pure, tested)
  scenery.ts           the base renderer (cached chunks, scorch marks) and the starfield / nebula
  sprites.ts           all the art, drawn with canvas paths and pre-rendered
  fx.ts                particles, explosions, shockwaves, shake, flashes, score popups
  audio.ts             synthesised sound effects (Web Audio)
  input.ts             keyboard + drag-to-fly pointer input
```

Everything is drawn with Canvas 2D (no three.js), so the game's download stays small. Add `?debug` to the URL to get the game as `window.spaceShooter` (for example `spaceShooter.scroll = spaceShooter.level.bossAt` jumps to the boss).
