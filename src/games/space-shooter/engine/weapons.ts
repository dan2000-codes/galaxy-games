/**
 * The player's arsenal: weapon types, power levels, pickups. Pure functions (tested).
 *
 * Weapon capsules cycle between the three types; grabbing one switches to the type it shows and
 * raises the power level by one (up to 5). Dying costs one level and any option pods.
 */
export type WeaponType = 'spread' | 'laser' | 'homing';
export const WEAPONS: WeaponType[] = ['spread', 'laser', 'homing'];

export const WEAPON_INFO: Record<WeaponType, { letter: string; color: string; name: string }> = {
  spread: { letter: 'S', color: '#ffb13d', name: 'SPREAD' },
  laser: { letter: 'L', color: '#5ff3f0', name: 'LASER' },
  homing: { letter: 'H', color: '#7cff6b', name: 'HOMING' },
};

export type PickupKind = WeaponType | 'bomb' | 'option';

export const MAX_LEVEL = 5;
export const MAX_OPTIONS = 2;
export const MAX_BOMBS = 5;
export const START_BOMBS = 3;

export interface Arms {
  type: WeaponType;
  level: number;
  /** Option pods flying beside the ship (0–2). */
  options: number;
  bombs: number;
}

export function newArms(): Arms {
  return { type: 'spread', level: 1, options: 0, bombs: START_BOMBS };
}

/** Applies a pickup. `maxed` = it had nothing left to give (the game awards points instead). */
export function applyPickup(a: Arms, kind: PickupKind): { arms: Arms; maxed: boolean } {
  switch (kind) {
    case 'bomb':
      return { arms: { ...a, bombs: Math.min(MAX_BOMBS, a.bombs + 1) }, maxed: a.bombs >= MAX_BOMBS };
    case 'option':
      return { arms: { ...a, options: Math.min(MAX_OPTIONS, a.options + 1) }, maxed: a.options >= MAX_OPTIONS };
    default:
      return {
        arms: { ...a, type: kind, level: Math.min(MAX_LEVEL, a.level + 1) },
        maxed: kind === a.type && a.level >= MAX_LEVEL,
      };
  }
}

/** What you keep after losing a ship. */
export function armsAfterDeath(a: Arms): Arms {
  return { ...a, level: Math.max(1, a.level - 1), options: 0, bombs: Math.max(a.bombs, START_BOMBS) };
}

/** One spread shot: x offset from the ship's nose and angle from straight up (radians, + = right). */
export interface Shot {
  dx: number;
  a: number;
}

const SPREAD: Shot[][] = [
  [],
  [{ dx: -6, a: 0 }, { dx: 6, a: 0 }],
  [{ dx: -6, a: 0 }, { dx: 6, a: 0 }, { dx: -10, a: -0.14 }, { dx: 10, a: 0.14 }],
  [{ dx: -8, a: 0 }, { dx: 0, a: 0 }, { dx: 8, a: 0 }, { dx: -10, a: -0.14 }, { dx: 10, a: 0.14 }],
  [{ dx: -8, a: 0 }, { dx: 0, a: 0 }, { dx: 8, a: 0 }, { dx: -10, a: -0.13 }, { dx: 10, a: 0.13 }, { dx: -12, a: -0.27 }, { dx: 12, a: 0.27 }],
  [
    { dx: -10, a: 0 }, { dx: -3, a: 0 }, { dx: 3, a: 0 }, { dx: 10, a: 0 },
    { dx: -12, a: -0.12 }, { dx: 12, a: 0.12 }, { dx: -14, a: -0.25 }, { dx: 14, a: 0.25 }, { dx: -16, a: -0.4 }, { dx: 16, a: 0.4 },
  ],
];

export function spreadPattern(level: number): Shot[] {
  return SPREAD[Math.max(1, Math.min(MAX_LEVEL, level))]!;
}

/** The laser is a piercing beam: wider and stronger with each level. */
export function laserStats(level: number) {
  return { width: 6 + level * 4, dps: 26 + level * 12 };
}

/** Homing: missiles per volley (plus twin forward shots). */
export function homingVolley(level: number) {
  return Math.max(1, Math.min(MAX_LEVEL, level));
}

/** Medals are worth more each time you catch one in a row; letting one fall resets the chain. */
export const MEDAL_VALUES = [100, 200, 500, 1000, 2000, 5000];
export const medalValue = (chain: number) => MEDAL_VALUES[Math.min(chain, MEDAL_VALUES.length - 1)]!;
