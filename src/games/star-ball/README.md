# Star Ball

A neon, space-themed pinball machine. Three balls per game; when nobody's playing, it plays itself (attract mode).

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

| Feature | How | Reward |
| --- | --- | --- |
| **Skill shot** | Plunge into the blinking top lane | 50,000 |
| **S·T·A·R lanes** | Light all four top lanes (the flippers shift the lit lanes) | Bonus multiplier +1 (up to 6×) and 25,000 |
| **Constellation** | Drop all five pink targets | 25,000 × constellations, and lights the **jackpot** at the black hole. Every second one lights **extra ball** |
| **Warp drive** | Hit all three cyan WARP targets | **2× scoring** for 30 seconds |
| **Planet storm** | Every 30th bumper hit | Bumpers worth 5,000 for 20 seconds |
| **Orbit combos** | Shoot the left / right orbit loops back to back | 5,000 × combo |
| **Black hole** | Shoot the ball into it | 10,000; collects a lit jackpot (100,000 × constellations) or extra ball |
| **Supernova multiball** | The third black hole | 3 balls (with a ball save). Every black hole is a **jackpot**: 250,000, then 50,000 more each time; orbits are worth 50,000 |
| **End-of-ball bonus** | Collected from every switch | × the bonus multiplier |
| **Ball save** | The first 10 seconds of each ball (15 s at multiball start) | A drained ball comes straight back |

High score is saved in the browser.

## Code

```
StarBallGame.tsx    React wrapper: canvas and buttons
engine/
  start.ts          canvas sizing (the machine's shape, letterboxed), fixed-step loop, handle for React
  Game.ts           the machine: physics loop, switches → rules, awards → light shows, sounds, display
  physics.ts        ball vs walls, posts, bumpers, flippers (tapered capsules), other balls (pure, tested)
  table.ts          the table layout: walls, bumpers, slings, targets, sensors, flippers (pure, tested)
  rules.ts          scoring and modes (pure, tested)
  render.ts         drawing: cached static table art + live lights, black hole, bumpers, balls, flippers
  dmd.ts            the dot-matrix display
  fx.ts             particles, shockwaves, fireworks, popups, table shake
  audio.ts          synthesised sounds (Web Audio)
  input.ts          keyboard + left/right-half touch input
```

Physics runs at 120 steps a second with 6 sub-steps each, so even a ball at full speed moves less than half its width per sub-step and can't pass through a wall. Add `?debug` to the URL to get the machine as `window.starBall` (for example `starBall.rules.holeCount = 2`, then sink the black hole for multiball).
