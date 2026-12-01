// Small math helpers used all over the game.

export const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Random number in [min, max). */
export const between = (min: number, max: number) => min + Math.random() * (max - min);

export function pickRandom<T>(list: readonly T[]): T | undefined {
  return list[Math.floor(Math.random() * list.length)];
}
