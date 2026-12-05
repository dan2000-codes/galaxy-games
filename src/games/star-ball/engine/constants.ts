/** Star Ball tuning. The machine is a fixed 500×960 virtual screen (backbox display + playfield). */
export const W = 500;
export const H = 960;
/** The backbox (dot-matrix display) occupies the top of the screen. */
export const HEADER = 100;

/** Simulation step and physics sub-steps per step (small steps: a fast ball can't skip a wall). */
export const STEP = 1 / 120;
export const SUBSTEPS = 6;

export const GRAVITY = 950;
export const BALL_R = 10;
export const MAX_SPEED = 2600;

export const FLIPPER = {
  length: 78,
  /** Radius at the pivot and at the tip. */
  r1: 12,
  r2: 6,
  /** Angle below / above horizontal (radians). */
  rest: 0.52,
  up: 0.45,
  /** Angular speeds, rad/s. */
  upSpeed: 26,
  downSpeed: 16,
  restitution: 0.3,
};

export const PLUNGER = {
  x: 463,
  rest: 925,
  /** Launch speed at no charge / full charge. */
  min: 900,
  max: 1950,
  /** Seconds to fully charge. */
  chargeTime: 0.9,
};

export const BALL_SAVE = 10;
export const MULTIBALL_SAVE = 15;
export const BALLS_PER_GAME = 3;

/**
 * Ramps: the ball follows the ramp's track. Climbing it costs speed (the ramp's steepness, plus
 * the table's own slope), so a weak shot runs out partway up and rolls back down.
 */
export const RAMP = {
  /** Gravity along a ramp's climb (px/s² per unit of height gained per unit travelled). */
  gUp: 2400,
  /** Rolling friction on the ramp, px/s². */
  friction: 160,
  /** Track half-width, for drawing. */
  halfWidth: 15,
  /** Slowest shot that gets onto a ramp at all (slower ones bounce off its lip). */
  minEntry: 150,
};
