/** Every tunable number for Space Ranger lives here. */

export const GALAXY = {
  /** Same seed → same galaxy for every player, every time. */
  seed: 20261129,
  systems: 28,
  /** Map size in light years. */
  width: 90,
  height: 56,
  minSpacing: 7,
  /** Generation retries until every system is reachable with jumps no longer than this. */
  connectRange: 12,
};

export type SecurityLevel = 0 | 1 | 2 | 3;

/** How safe a system is. Fewer patrols → more pirates, tougher pirates, bigger bounties. */
export const SECURITY: readonly { name: string; color: string; pirates: [number, number]; pirateHull: number; bountyMult: number; blurb: string }[] = [
  { name: 'Secure', color: '#5ff3a0', pirates: [0, 1], pirateHull: 30, bountyMult: 1, blurb: 'Heavily patrolled. Pirates rarely risk it here.' },
  { name: 'Patrolled', color: '#5fc8ff', pirates: [2, 3], pirateHull: 40, bountyMult: 1.2, blurb: 'Occasional patrols. Expect a few raiders.' },
  { name: 'Lawless', color: '#ffb020', pirates: [4, 6], pirateHull: 55, bountyMult: 1.5, blurb: 'No patrols. Pirate gangs hunt in packs.' },
  { name: 'Anarchy', color: '#ff3d5a', pirates: [7, 10], pirateHull: 70, bountyMult: 2, blurb: 'Pirate territory. Only the bold come here.' },
];

export const SHIP = {
  maxSpeed: 260,
  boostMult: 3.5,
  /** How quickly velocity follows the throttle (higher = snappier, less drift). */
  grip: 1.8,
  throttleRate: 0.6,
  pitchRate: 1.25,
  yawRate: 0.9,
  rollRate: 2.2,
  hullMax: 100,
  shieldRegen: 9,
  shieldRegenDelay: 2.5,
  laserCooldown: 0.14,
  laserSpeed: 1600,
  laserLife: 1.6,
  /** Bolts bend toward the target's lead point when you aim within this angle (radians). */
  aimAssist: 0.05,
  radius: 6,
};

export const PIRATE = {
  speed: 210,
  turnRate: 1.15,
  fireCooldown: 0.9,
  laserDamage: 5,
  laserSpeed: 1100,
  aggroRange: 3500,
  fireRange: 1700,
  fireCone: 0.12,
  /** Random aim error (radians). */
  inaccuracy: 0.035,
  bounty: 90,
  radius: 9,
};

export const WORLD = {
  /** Hostiles within this distance stop the hyperdrive. */
  massLock: 3000,
  dockRange: 170,
  dockSpeed: 85,
  /** Fly within planet radius + this to survey it. */
  surveyRange: 1200,
  sunDistance: 90000,
  radarRange: 6000,
};

export const PRICES = {
  fuelPerLy: 10,
  repairPerPoint: 3,
  discoveryBonus: 150,
  surveyBonus: 250,
  /** Fraction of credits lost when the ship is destroyed (insurance excess). */
  deathPenalty: 0.25,
  startCredits: 200,
};

export type UpgradeKind = 'laser' | 'shield' | 'tank';

export const UPGRADES: Record<UpgradeKind, readonly { name: string; value: number; cost: number }[]> = {
  laser: [
    { name: 'Pulse Laser', value: 10, cost: 0 },
    { name: 'Burst Laser', value: 16, cost: 900 },
    { name: 'Plasma Lance', value: 26, cost: 2600 },
  ],
  shield: [
    { name: 'Basic Shield', value: 60, cost: 0 },
    { name: 'Deflector', value: 110, cost: 800 },
    { name: 'Aegis Array', value: 180, cost: 2400 },
  ],
  tank: [
    { name: 'Standard Tank', value: 14, cost: 0 },
    { name: 'Extended Tank', value: 22, cost: 600 },
    { name: 'Long-range Tank', value: 32, cost: 1800 },
  ],
};

export const UPGRADE_LABEL: Record<UpgradeKind, string> = { laser: 'Laser damage', shield: 'Shield strength', tank: 'Fuel tank (ly)' };

export const RANKS: readonly { kills: number; name: string }[] = [
  { kills: 0, name: 'Rookie' },
  { kills: 5, name: 'Deputy' },
  { kills: 15, name: 'Ranger' },
  { kills: 35, name: 'Marshal' },
  { kills: 70, name: 'Legend' },
];
