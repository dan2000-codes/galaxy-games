# Moon Rescue

Astronauts are stranded on the moon. Drop from the mothership through a belt of drifting rocks, land gently on a landing pad and pick one up. On the way home the rocks hatch into aliens that shoot at you: blast your way up, line up under the mothership's bay and dock. Then go back for the next one. When nobody's playing, the title screen plays itself.

## Controls

| | Keyboard | Tablet / phone |
| --- | --- | --- |
| Launch from the mothership | ↓ or Space | Pull the stick down |
| Steer | ← → (or A / D) | Push the stick left / right |
| Main engine (slow your fall, climb) | ↑ (or W) | Push the stick up |
| Dive / brake a climb | ↓ (or S) | Pull the stick down |
| Fire (upwards) | Space, Z or X | FIRE |
| Pause | P or ❚❚ | ❚❚ |
| Start | Enter | Tap |

## Rules

| | |
| --- | --- |
| **Landing** | Only on a landing pad, both feet on it, falling slower than the safe speed. Near the ground a speed bar appears beside the lander: green means safe. Touching the hills anywhere else is a crash. |
| **Rescue** | Land on a pad with astronauts waiting (its lights blink and a green beam shines up). One runs aboard, and you top up some fuel. |
| **The way home** | Once someone's aboard, the rocks hatch into aliens: pink saucers and green stalkers drop shots straight down, and cyan jellies bob up and down. Shoot them (your gun fires upwards; it bounces off rocks). An alien glows just before it fires. |
| **Docking** | Fly up into the bay under the mothership. Its guide lights turn green when you're lined up; off-centre, you bounce off the hull. Docking refuels you, and the fuel you have left is worth points. |
| **Rocks** | Every rock drifts at its own pace, so faster ones catch slower ones up and knock them back: gaps open and close as you watch. |
| **Fuel** | The engines burn fuel. Run out and you fall. |
| **Meteors** | From wave 2, meteors rain down on the way to the surface: watch for the warning arrow at the top. Shoot them for points. |
| **Waves** | Six astronauts a wave. A crash with someone aboard loses them. Each wave has a new moonscape, faster rocks, more aliens and a faster mothership. |
| **Score** | Pickup 250 × wave, rescue 1,000 × wave + fuel left, aliens 150 / 200 / 300 × wave, end-of-wave bonus per astronaut saved, 5,000 for a perfect wave. A spare lander every 25,000. |

High score is saved in the browser.

## Code

```
MoonRescueGame.tsx   React wrapper: canvas, buttons, stick + FIRE on tablets
engine/
  start.ts           canvas sizing, fixed-step loop, handle for React
  Game.ts            the game: flight, landing, rescue, aliens, docking, waves, demo pilot, HUD
  rules.ts           moon terrain and pads, rock lanes, touchdown / docking checks, difficulty (pure, tested)
  constants.ts       tuning
  art.ts             all the drawing: sky and Earth, moon surface, rocks, mothership, lander, astronauts, aliens
  fx.ts              sparks, dust, debris, explosions, popups, shake
  audio.ts           synthesised sounds (Web Audio)
  input.ts           keyboard + on-screen stick and button
```

The demo pilot on the title screen plans each hop between rock lanes by rehearsing it against where everything will be, since the lanes move predictably. Add `?debug` to the URL to get the game as `window.moonRescue`.
