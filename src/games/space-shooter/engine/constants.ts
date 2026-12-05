/** Space Shooter tuning. The playfield is a fixed 480×720 virtual screen, scaled to fit the window. */
export const W = 480;
export const H = 720;
export const TILE = 32;
export const COLS = W / TILE; // 15
/** The base is drawn in pre-rendered chunks of this many rows. */
export const CHUNK_ROWS = 24;
export const CHUNK_H = CHUNK_ROWS * TILE;
/** Fixed simulation step (seconds). */
export const STEP = 1 / 60;

/** Scroll speed over the base, px/s. */
export const SCROLL_SPEED = 54;
/** Empty space before the base starts, rows. */
export const INTRO_ROWS = 26;
/** Length of a stage's base before the boss arena, rows. */
export const STAGE_ROWS = 230;
/** The wide deck where the boss is fought, rows. */
export const ARENA_ROWS = 30;

export const PLAYER = {
  speed: 290,
  /** Bullets must hit this small core to count, like most shooters. */
  hitR: 4,
  /** Radius for crashing into air enemies. */
  bodyR: 9,
  pickupR: 26,
  invuln: 2.6,
  respawn: 1.4,
  minY: 70,
  /** Spare ships at the start. */
  startLives: 3,
  /** Finger / mouse drag → ship movement. */
  dragGain: 1.35,
};

/** A spare ship every this many points. */
export const EXTEND_EVERY = 150_000;

export interface StageTheme {
  name: string;
  /** Hull plate colour, r g b. */
  hull: [number, number, number];
  /** Glowing details on the base. */
  accent: string;
  /** Blinking edge lights. */
  light: string;
  /** Boss trim. */
  boss: string;
  /** Background nebula tint. */
  nebula: string;
}

export const STAGES: StageTheme[] = [
  { name: 'OUTER DOCKS', hull: [74, 88, 112], accent: '#5ff3f0', light: '#ffcc55', boss: '#ff4fd8', nebula: '#3a2a8a' },
  { name: 'REACTOR SPINE', hull: [104, 82, 74], accent: '#ff9a3d', light: '#ff5a5a', boss: '#ffb13d', nebula: '#8a2a3a' },
  { name: 'COMMAND CITADEL', hull: [72, 70, 104], accent: '#b28cff', light: '#5ff3f0', boss: '#7cff6b', nebula: '#1f5a6a' },
];
