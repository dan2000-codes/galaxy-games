/** Moon Rescue tuning. The playfield is a fixed 480×720 virtual screen, scaled to fit the window. */
export const W = 480;
export const H = 720;
/** Fixed simulation step (seconds). */
export const STEP = 1 / 60;
/** Score bar across the top. */
export const HUD_H = 34;

/** The mothership drifts back and forth across the top of the screen. */
export const SHIP = {
  y: 78,
  /** Half the hull's width. */
  halfW: 84,
  /** Underside of the hull: the lander docks by flying up into the bay here. */
  bottom: 100,
  top: 56,
  /** The bay opening is this wide; the lander must be lined up within ±DOCK_TOLERANCE of its centre. */
  bayW: 42,
  /** Keep the ship's centre between these. */
  minX: 96,
  maxX: W - 96,
};
export const DOCK_TOLERANCE = 14;
/** The lander's centre when it sits in the bay. */
export const DOCK_Y = SHIP.bottom - 4;

/** The rock / alien belt between the ship and the moon: lanes of things moving sideways. */
export const BELT = {
  firstRow: 180,
  rowGap: 74,
  /** Lanes wrap around: things leave one side and come back on the other, over this span. */
  span: W + 80,
  /** Space left between neighbours in a lane, so there's always a way through. */
  minGap: 72,
};

export const LANDER = {
  /** Half the body's width (and its collision radius). */
  halfW: 11,
  /** Feet are this far below the centre. */
  feet: 12,
  /** Top of the cabin above the centre. */
  top: 10,
  gravity: 38,
  thrust: 108,
  /** Pushing down (↓) in flight: dive on the way down, brake on the way up. */
  dive: 75,
  side: 250,
  /** Sideways speed fades by this factor per second when not steering. */
  sideDrag: 2.2,
  maxVx: 150,
  maxFall: 165,
  maxRise: 135,
  /** Safe touchdown speeds. */
  landVy: 78,
  landVx: 52,
  /** Fuel: a full tank, and how fast thrusting / steering burns it (per second). */
  fuel: 100,
  burnThrust: 4.2,
  burnSide: 1.5,
  /** Fuel taken on at a pad along with the astronaut. */
  padFuel: 35,
  fireEvery: 0.17,
  bulletSpeed: 520,
  startLives: 3,
  respawn: 1.8,
  invuln: 2,
};

export const SURFACE = {
  /** Highest point the hills reach (smallest y). */
  peakY: 572,
  /** Landing pad heights range. */
  padMinY: 618,
  padMaxY: 676,
  padW: 58,
  pads: 3,
};

/** Astronauts to rescue each wave. */
export const PER_WAVE = 6;
/** A spare lander every this many points. */
export const EXTRA_EVERY = 25_000;

export const SCORE = {
  pickup: 250,
  rescue: 1000,
  /** Per unit of fuel left when docking with a passenger. */
  fuelBonus: 10,
  /** Per astronaut saved at the end of a wave, × the wave number. */
  waveBonus: 500,
  perfect: 5000,
  alien: [150, 200, 300] as const,
};
