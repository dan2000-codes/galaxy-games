/**
 * How big an explosion is. Pure functions, so they're easy to test and tune.
 */
import { ANIM, EXPLOSION } from '@/games/gem-cascade/config';
import type { Special } from '@/games/gem-cascade/game/types';

export type Power = 1 | 2 | 3 | 4;

/**
 * Power tier for a cleared piece: driven by the size of the connected group it belonged to,
 * bumped up when the move clears a lot of pieces at once.
 */
export function explosionPower(groupSize: number, clearedInStep: number): Power {
  const bySize = groupSize >= 6 ? 4 : groupSize === 5 ? 3 : groupSize === 4 ? 2 : 1;
  const byTotal = clearedInStep >= 14 ? 4 : clearedInStep >= 9 ? 3 : clearedInStep >= 6 ? 2 : 1;
  return Math.max(bySize, byTotal) as Power;
}

/** Minimum power for pieces destroyed by a special gem's blast. */
export function blastPower(special: Special): Power {
  return special === 'nova' ? 4 : special === 'bomb' ? 3 : 2;
}

/** When a clearing piece bursts (ms after it starts clearing). Until then it cracks and shakes. */
export const burstDelayMs = (power: Power) => ANIM.clearMs * 0.32 + EXPLOSION.windupMs[power];

/** How long the store should let a clear play before gravity kicks in. */
export const clearDurationMs = (power: Power) => ANIM.clearMs + EXPLOSION.windupMs[power];
