// Every number you might want to tweak lives here.

export const VIEW_W = 224; // virtual screen width in "pixels"
export const VIEW_H = 288; // virtual screen height

export const Colors = {
  player: 0x33ddff,
  playerShot: 0xffffff,
  enemyShot: 0xff5555,
  barrier: 0x3377ff,
  eye: 0x000000,
  robotRows: [0xff44cc, 0xffaa22, 0xffaa22, 0x99ff33, 0x99ff33],
  swoopRows: [0xff66ff, 0x66ffcc, 0xffee55],
  ufo: 0xff3344,
  ufoDome: 0x99ddff,
  ufoLight: 0xffff66,
  guard: 0xff9933,
  guardCockpit: 0xffffff,
  drone: 0xbb77ff,
  droneEye: 0xffffff,
  beam: 0xff66ff,
  carrierHull: 0x8899bb,
  carrierAccent: 0x445577,
  carrierCore: 0xff3355,
  carrierCoreInner: 0xffee66,
  shield: 0x33ffee,
  fireballOuter: 0xff5500,
  fireballInner: 0xffcc00,
};

export const Tuning = {
  player: {
    speed: 100, // pixels per second
    minX: 10, maxX: VIEW_W - 10,
    minY: 18, maxY: 44,
    lives: 3,
    respawnDelay: 1.5, // seconds after death before the next ship appears
    invincibleTime: 2,
  },
  playerShot: { speed: 280, w: 2, h: 6 },
  enemyShot: { speed: 90, w: 2, h: 5 },
  extraLifeScore: 10000,
  rankSpeedBonus: 0.25, // each loop through all missions makes enemies 25% faster
  popupTime: 1, // seconds a bonus score stays on screen
  voice: {
    pitch: 0.1, // 0–2; very low sounds most robotic
    rate: 0.8, // 1 = normal speed
    volume: 1,
  },

  // ---- Mission 1: Wall Defense ----
  wall: {
    cols: 8, rows: 5,
    spacingX: 20, spacingY: 16,
    top: 245, // y of the top row
    stepX: 3, // pixels per march step
    stepDown: 8,
    stepTime: 0.45, // seconds between steps with a full grid
    minStep: 0.03, // fastest step when few robots are left
    fireInterval: 1.0,
    maxBullets: 3,
    landLine: 76, // robots reaching this y have invaded
    points: [30, 20, 20, 10, 10], // per row, top to bottom
  },
  ufo: {
    y: 264,
    deploySpeed: 70, // while dropping robots at the start of mission 1
    speed: 55, // later random fly-bys
    minDelay: 8, maxDelay: 16, // seconds between fly-bys
    points: 500,
  },
  barrier: {
    centerY: 68, edgeY: 54, // the arc is highest in the middle
    rows: 2,
    blockW: 4, blockH: 3,
    margin: 6,
    onMin: 3, onMax: 6, // seconds the barrier stays up
    offMin: 0.6, offMax: 1.4, // seconds it stays down
    warnTime: 0.6, // flicker before it switches off
  },

  // ---- Mission 2: Swoop Squadron + Beam Drones ----
  swoop: {
    cols: 6, rows: 3,
    spacingX: 24, spacingY: 18,
    top: 240,
    swayAmp: 16, swaySpeed: 0.8, // the formation drifts side to side
    diveInterval: 1.5,
    diveTime: 2.4, // seconds to follow the dive curve
    maxDivers: 2,
    returnSpeed: 110,
    maxBullets: 4,
    points: [50, 40, 30], // doubled when hit while diving
  },
  drones: {
    count: 2, // drones in the first wave
    firstWaveDelay: 5, // seconds into the mission before the commander drops the first wave
    nextWaveDelay: 1.5, // pause between a wave being destroyed and the commander arriving with the next
    y: 160,
    hp: 1, // +1 per rank
    speed: 25,
    spacing: 50, // drones aim this far apart so they don't stack up
    idleMin: 2, idleMax: 4,
    chargeTime: 1.1, // warning glow before the beam
    fireTime: 0.8,
    beamWidth: 3,
    points: 500,
    secondWave: 0, // drones the commander brings back once the first wave is destroyed (0 = no second wave)
    extraPerRank: 0, // extra first-wave drones per rank (was 1, up to +2)
    arriveSpeed: 60, // how fast dropped drones descend to their patrol height
  },
  guards: {
    // Three escorts per drone, placed relative to it: left, right and underneath.
    offsets: [{ x: -20, y: -5 }, { x: 20, y: -5 }, { x: 0, y: -17 }],
    w: 12, h: 9, // size of each guard ship
    followRate: 8, // higher = snappier formation keeping
    fireMin: 2.5, fireMax: 5,
    diveSpeed: 100, // when their drone is destroyed they dive at the player
    points: 60,
  },

  // ---- Mission 3: Vortex ----
  vortex: {
    count: 16, // robots to destroy; ones that escape come back later
    maxActive: 3,
    spawnInterval: 1.1,
    emergeTime: 2.6, // seconds to fly out of the vortex
    startZ: -1600,
    centerX: VIEW_W / 2, centerY: 150,
    radius: 70, // spiral radius when a robot arrives
    turns: 1.25, // spiral turns while emerging
    diveSpeed: 110,
    tunnelRadius: 80, // radius of the spiral arms deep in the tunnel
    tunnelFlare: 1.6, // arms widen by up to this much (x radius) near the front, reaching the screen edges
    tunnelLength: 2600, // how far back the arms reach
    tunnelPoints: 900,
    swirlSpin: 0.8,
    emergePoints: 150, // reward for hitting robots while they're still far away
    divePoints: 80,
  },

  // ---- Boss: Command Carrier ----
  carrier: {
    y: 200,
    swayAmp: 50, swaySpeed: 0.5,
    ringRadius: 30, // outer (cyan) shield
    segments: 24,
    gapEvery: 6, // every 6th outer segment starts missing
    spin: 0.9, // radians per second
    innerRadius: 13, // inner (red) shield: no starting gaps, spins the other way
    innerSegments: 12,
    innerSpin: -1.3,
    coreSize: 8, // the yellow center: the only part that takes damage
    coreHp: 1, hpPerRank: 0, // one hit on the yellow core destroys the carrier
    fireInterval: 2.6, // spread of normal shots
    spreadShots: 3, spreadAngle: 0.25,
    fireballInterval: 2.6, // time between fireball pairs
    fireballGap: 0.35, // the second fireball follows this long after the first
    fireballSpeed: 75, // medium: slower than normal shots (90), so you can see them coming
    fireballSize: 7,
    segmentPoints: 10,
    points: 2000,
    deathTime: 1.8, // seconds of explosions before the mission ends
  },
};
