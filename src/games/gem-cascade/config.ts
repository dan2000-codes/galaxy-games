/**
 * Every gameplay and presentation tunable lives here.
 * Tweak values in this file instead of hunting through components.
 */

export const BOARD = {
  rows: 8,
  cols: 8,
  /** Number of distinct gem kinds in play (max = GEMS.length). */
  kinds: 6,
} as const;

/** Per-level layouts, moves and targets live in src/game/levels.ts. */
export const RULES = {
  pointsPerGem: 10,
  /** Points per ice layer cracked. */
  pointsPerIce: 30,
  /** Points per chain broken. */
  pointsPerUnlock: 40,
  /** Bonus per unused move when it is converted in the end-of-level finale. */
  pointsPerLeftoverMove: 150,
  /** Max leftover moves turned into specials in the finale (keeps it snappy). */
  maxFinaleSpecials: 12,
  /** How many finale specials go off together in each wave. */
  finaleBatch: 3,
  /** Extra points for each gem beyond 3 in a single match group. */
  bonusPerExtraGem: 20,
  /** Seconds of inactivity before a hint is shown. */
  hintDelayMs: 5000,
} as const;

/** Animation timings. The store waits on these, and the renderer animates with them. */
export const ANIM = {
  swapMs: 170,
  clearMs: 280,
  settleMs: 70,
  /** Gravity in rows / second^2 used for falling gems. */
  gravity: 70,
  landSquashMs: 220,
} as const;

/** Time (ms) for a gem to fall `rows` rows under ANIM.gravity. */
export function fallDurationMs(rows: number): number {
  if (rows <= 0) return 0;
  return Math.sqrt((2 * rows) / ANIM.gravity) * 1000;
}

/** The space objects that act as the matchable pieces (built in three/spaceObjects.tsx). */
export type PieceShape = 'redPlanet' | 'star' | 'ufo' | 'ringedPlanet' | 'blackHole' | 'rocket';

export interface GemStyle {
  name: string;
  color: string;
  shape: PieceShape;
}

/**
 * Visual identity of each piece kind. The code still calls them "gems" (tiles / kinds), but each
 * is a space object. Colour AND silhouette differ so the game stays colour-blind friendly.
 */
export const GEMS: readonly GemStyle[] = [
  { name: 'Red Planet', color: '#ff3d5a', shape: 'redPlanet' },
  { name: 'Star', color: '#ffb020', shape: 'star' },
  { name: 'UFO', color: '#3ddc84', shape: 'ufo' },
  { name: 'Ringed Planet', color: '#2f9bff', shape: 'ringedPlanet' },
  { name: 'Black Hole', color: '#a35cff', shape: 'blackHole' },
  { name: 'Rocket', color: '#5ff3f0', shape: 'rocket' },
];

/** Shared look settings for the pieces. */
export const GEM_LOOK = {
  /** Resting self-glow of a piece's main surface (stars glow more; see spaceObjects.tsx). */
  baseGlow: 0.12,
  /** Strength of the coloured halo around each piece (0 = off). */
  haloStrength: 0.4,
  /** Average seconds between twinkle glints on a piece. */
  glintEvery: 6,
} as const;

export const VISUAL = {
  gemSize: 0.42,
  boardPadding: 0.6,
  /** Glow of the board's grid lines and corner ticks (0 = off). */
  gridGlow: 0.14,
  /** Brightness of the neon rim around the board. */
  rimGlow: 0.6,
  bloom: { intensity: 0.45, threshold: 0.92, smoothing: 0.25 },
  particlesPerGem: 14,
  maxParticles: 900,
} as const;

/**
 * Effect brightness. Values above 1 cross the bloom threshold and glow; keep them modest so
 * clears read as colourful sparkles rather than flash-bangs.
 * Everything is halved automatically when the player has "reduce motion" enabled.
 */
export const FX = {
  /** Extra emissive glow a gem reaches at the peak of its clear animation. */
  clearGlow: 0.8,
  /** Glow when a special gem is created. */
  createGlow: 0.9,
  particleBrightness: 1.35,
  /** 0..1 – how much particles are mixed toward white (0 = pure gem colour). */
  particleWhiteness: 0.2,
  ringBrightness: 1.1,
  ringMaxOpacity: 0.55,
  beamBrightness: 1.15,
  beamMaxOpacity: 0.45,
  /** Starting thickness of a line-clear beam, in cells. */
  beamWidth: 0.45,
  /** Largest shockwave radius (nova), in cells. */
  maxRingSize: 5,
} as const;

/**
 * Background music (generated live in src/audio/music.ts).
 * As moves run out, the tune rises in pitch (in whole semitones, at bar boundaries so it stays
 * musical) and speeds up. In the last few moves the arpeggio doubles up and a ticking hat joins in.
 */
export const MUSIC = {
  volume: 0.55,
  bpm: 92,
  /** Tempo when the last move is reached. */
  maxBpm: 126,
  /** Semitones the key rises by from the first move to the last. */
  maxTranspose: 7,
  /** At or below this many moves left, the music switches to "urgent" mode. */
  urgentMoves: 5,
} as const;

/**
 * Space ambience (src/audio/ambience.ts): a slowly evolving drone, filtered "solar wind" and
 * distant signal pings in a long reverb. Plays under the music; the 🎵 button toggles both.
 */
export const AMBIENCE = {
  volume: 0.6,
  /** Root of the drone (Hz). 55 = A1, matching the music's key. */
  droneRoot: 55,
  /** Average seconds between distant pings. */
  pingEvery: 6,
  /** Reverb tail length (seconds). */
  reverbSeconds: 6,
} as const;

/**
 * Explosions when pieces are cleared. Every cleared piece cracks and bursts into 3D chunks; how
 * spectacular it is depends on the move's power tier (1–4, see src/fx/explosion.ts):
 *   tier 1 = match of 3 · tier 2 = match of 4 · tier 3 = match of 5 / bomb · tier 4 = 6+ / supernova
 * Arrays are indexed by tier (index 0 unused).
 */
export const EXPLOSION = {
  /** 3D fragments each piece breaks into, and how fast they fly. */
  chunks: [0, 7, 10, 14, 18],
  chunkSpeed: [0, 3, 3.8, 4.8, 6],
  /** Glowing sparks per piece. */
  sparks: [0, 8, 12, 18, 26],
  /** Extra time the piece shakes and cracks before it bursts (ms). */
  windupMs: [0, 0, 40, 90, 140],
  /** Fireball size in cells at the centre of the match (0 = none). */
  fireball: [0, 0, 1.6, 2.6, 4.2],
  /** Expanding rings from the centre of the match. */
  rings: [0, 0, 1, 2, 3],
  /** Camera shake added at the moment of the burst. */
  shake: [0, 0.06, 0.22, 0.45, 0.8],
  /** Camera zoom "punch" (fraction of the distance). */
  zoomPunch: [0, 0, 0.02, 0.045, 0.08],
  /** Colour-fringing (chromatic aberration) pulse. */
  aberration: [0, 0, 0.0015, 0.003, 0.005],
  /** Time scale during the hit-stop slow-motion (1 = no slow-mo). */
  slowMo: [1, 1, 1, 0.35, 0.2],
  hitStopMs: 180,
  /** Tier at which lightning arcs from the blast centre to the exploding pieces. */
  lightningTier: 4,
  /** Coloured flash around the screen edges (opacity). */
  edgeFlash: [0, 0, 0, 0.35, 0.55],
  /** Callouts for big single matches (cascades have their own). */
  callouts: ['', '', 'Boom!', 'Kaboom!', 'Big Bang!'],
} as const;

/** Juice that isn't about brightness: motion, ripples, ambient life. */
export const JUICE = {
  /** Max sparks flying to the score bar per clear step. */
  maxScoreSparks: 14,
  /** How far neighbouring gems are pushed by a blast (cells). */
  rippleStrength: 0.22,
  /** Radius (cells) the ripple reaches. */
  rippleRadius: 3.2,
  /** Board tilt following pointer / device orientation (radians). */
  maxTilt: 0.09,
  /** Seconds between shine sweeps across the gems, and how long a sweep takes. */
  shineEvery: 7,
  shineDuration: 1.6,
  shineIntensity: 0.45,
  /** Screen-space distortion shockwave on bombs / novas. Set amplitude to 0 to disable. */
  shockwave: { speed: 1.4, maxRadius: 0.55, waveSize: 0.18, amplitude: 0.035 },
} as const;

/** Deep-space backdrop (src/components/three/Space.tsx). */
export const SPACE = {
  stars: 3200,
  /** Cruising speed of the starfield flying toward you (world units / s). */
  cruiseSpeed: 1.6,
  /** Speed at full cascade "heat" – the stars warp past. */
  warpSpeed: 14,
  /** Average seconds between shooting stars. */
  shootingStarEvery: 5,
  showPlanet: true,
} as const;

/**
 * Space-sector themes. Levels cycle through these (or pick one explicitly in levels.ts).
 * `nebula` = deep-space base + two faint gas colours; `grid` = glowing panel lines on the board.
 */
export interface Theme {
  name: string;
  nebula: [string, string, string];
  tileA: string;
  tileB: string;
  frame: string;
  grid: string;
  star: string;
  accent: string;
  accent2: string;
  /** Gas giant: base, band and atmosphere colours. */
  planet: [string, string, string];
  rings: boolean;
}

export const THEMES: readonly Theme[] = [
  {
    name: 'Orion Drift', nebula: ['#02030a', '#0f1440', '#4a2185'], tileA: '#0c1030', tileB: '#10153b', frame: '#0b0e24',
    grid: '#4fc3ff', star: '#d6e6ff', accent: '#ff4fd8', accent2: '#5ff3f0', planet: ['#2b1f6e', '#8a6cff', '#7ad7ff'], rings: true,
  },
  {
    name: 'Andromeda Deep', nebula: ['#010508', '#062434', '#0f5f70'], tileA: '#071a26', tileB: '#0a2232', frame: '#06131c',
    grid: '#26d7c6', star: '#c8fff6', accent: '#26d7c6', accent2: '#b6ff6a', planet: ['#0b3d4a', '#3fb8a8', '#9ffff0'], rings: false,
  },
  {
    name: 'Red Giant', nebula: ['#070203', '#2a0a0c', '#7a2412'], tileA: '#1c0b0c', tileB: '#250f10', frame: '#130708',
    grid: '#ff7a3d', star: '#ffe2c8', accent: '#ff6a3d', accent2: '#ffd166', planet: ['#6a210e', '#ff8a3d', '#ffb36b'], rings: true,
  },
  {
    name: 'Pulsar Verge', nebula: ['#020604', '#0a2416', '#2a5a2a'], tileA: '#0a1c12', tileB: '#0e2618', frame: '#07140c',
    grid: '#7be36b', star: '#e6ffd8', accent: '#7be36b', accent2: '#ffe27a', planet: ['#1a4026', '#6fd07a', '#d4ff9a'], rings: false,
  },
  {
    name: 'Comet Halo', nebula: ['#02030c', '#101e48', '#2f6f9a'], tileA: '#0e1838', tileB: '#121f46', frame: '#0a1128',
    grid: '#9ec8ff', star: '#eef6ff', accent: '#7aa8ff', accent2: '#9effe6', planet: ['#24346e', '#9ec8ff', '#e0f7ff'], rings: true,
  },
];

/** 1 normally, 0.5 when the OS asks for reduced motion. Use to scale flashy effects. */
export const fxScale = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0.5 : 1;
