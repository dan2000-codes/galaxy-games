# Star Ball

A neon, space-themed pinball machine in 3D: raised walls, planet bumpers, two ramps that arc over the table, a black-hole vortex and a chrome ball, all with bloom lighting. Three balls per game; when nobody's playing, it plays itself (attract mode).

## Controls

| | Keyboard | Tablet / phone (or mouse) |
| --- | --- | --- |
| Left flipper | ← , Z or left Shift | Touch the left half of the screen |
| Right flipper | → , / or right Shift | Touch the right half |
| Plunger | Hold Space (or ↓ / Enter), release to launch: the longer you hold, the harder | Hold the right half while the ball is in the shooter lane, release to launch |
| Nudge | ↑ or N (too many and it **TILTS**: flippers die, bonus lost) | |
| Pause | P or ❚❚ | ❚❚ |
| Start | Enter | Tap |

## Rules and bonuses

Several goals run side by side, so there's always a choice of what to shoot for.

| Feature | How | Reward |
| --- | --- | --- |
| **Ramps** (COMET left, NOVA right) | Hit the ramp entrance hard enough to climb it; a weak shot rolls back down | 25,000 (combos with orbits); every two ramps light the **lock** |
| **Ball lock → Supernova multiball** | Shoot the black hole while LOCK is lit, twice; the third lit lock starts multiball | 3 balls; every black hole is a **jackpot** (250,000, then 50,000 more each); ramps 75,000, orbits 50,000 |
| **Missions** | The slingshots change which planet is offered (blinking light); the black hole starts it | 30 seconds to visit it: **Mars** 3 ramps, **Jupiter** 20 bumpers, **Saturn** 3 orbits, **Neptune** 6 targets. 150,000 × planets visited |
| **Galactic Core** (wizard mode) | Visit all four planets | 4-ball multiball for 45 seconds, **every switch ×5**, ramps and black hole 500,000 |
| **S·T·A·R lanes** | Light all four top lanes (the flippers shift the lit lanes) | Bonus multiplier +1 (up to 6×), 25,000, and lights the next **mission** |
| **Skill shot** | Plunge into the blinking top lane | 50,000 |
| **Constellation** | Drop all five pink targets | Lights the black-hole **jackpot**; every second one lights **extra ball** |
| **Warp drive** | Hit all three cyan WARP targets | **2× scoring** for 30 seconds (and relights the kickback) |
| **Planet storm** | Every 30th bumper hit | Bumpers worth 5,000 for 20 seconds |
| **Combos** | Ramps and orbits back to back (within 4 seconds) | Each shot worth more: ×2, ×3… |
| **Kickback** | Left outlane, while lit (it starts lit; three inlane passes relight it) | Fires the ball back into play |
| **End-of-ball bonus** | Collected from every switch | × the bonus multiplier |
| **Ball save** | The first 10 seconds of each ball (longer at multiball and Galactic Core) | A drained ball comes straight back |

The black hole gives one award per shot, in this order: lit lock, lit jackpot, then a waiting mission.

High score is saved in the browser.

## Code

```
StarBallGame.tsx    React wrapper: the 3D canvas, the 2D canvas over it, and buttons
engine/
  start.ts          canvas sizing (the machine's shape, letterboxed), fixed-step loop, handle for React
  Game.ts           the machine: physics loop, ramps, switches → rules, awards → light shows, sounds, display
  physics.ts        ball vs walls, posts, bumpers, flippers, other balls; ramp tracks (pure, tested)
  table.ts          the table layout: walls, bumpers, slings, targets, sensors, ramps, lights (pure, tested)
  rules.ts          scoring, missions, locks, multiball, wizard mode (pure, tested)
  scene3d.ts        the 3D machine (three.js): geometry, lights, bloom, per-frame animation, light states
  art.ts            the painted playfield (a texture on the 3D table) and the backbox
  overlay.ts        the 2D layer: dot-matrix display, effects drawn through the 3D camera, mode timers
  dmd.ts            the dot-matrix display
  fx.ts             particles, shockwaves, fireworks, popups, table shake
  audio.ts          synthesised sounds (Web Audio)
  input.ts          keyboard + left/right-half touch input
```

The physics is 2D (the table's surface) at 120 steps a second with 6 sub-steps each, so a ball at full speed can't pass through a wall. Ramps are tracks: a ball that crosses a ramp's mouth heading up the table follows the track in 3D, slowed by the climb, until it drops off the end onto an inlane or rolls back out. The 3D scene only draws what the physics decides.

Add `?debug` to the URL to get the machine as `window.starBall` (for example `starBall.rules.lockLit = true`, then sink the black hole). Record the card preview with `GPU=1 npm run previews -- star-ball` (3D needs the graphics card).
