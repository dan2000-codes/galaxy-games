import { describe, expect, it } from 'vitest';
import { blastPower, burstDelayMs, clearDurationMs, explosionPower } from './explosion';

describe('explosionPower', () => {
  it.each([
    [3, 3, 1],
    [4, 4, 2],
    [5, 5, 3],
    [6, 6, 4],
    [7, 7, 4],
  ])('a group of %i (clearing %i) is tier %i', (size, cleared, tier) => {
    expect(explosionPower(size, cleared)).toBe(tier);
  });

  it('bumps the tier when a move clears many pieces at once', () => {
    expect(explosionPower(3, 6)).toBe(2); // two separate matches of 3
    expect(explosionPower(3, 9)).toBe(3);
    expect(explosionPower(3, 14)).toBe(4);
  });

  it('gives specials big blasts', () => {
    expect(blastPower('lineH')).toBe(2);
    expect(blastPower('bomb')).toBe(3);
    expect(blastPower('nova')).toBe(4);
  });

  it('winds up longer for bigger explosions, and the clear lasts past the burst', () => {
    expect(burstDelayMs(4)).toBeGreaterThan(burstDelayMs(1));
    for (const p of [1, 2, 3, 4] as const) expect(clearDurationMs(p)).toBeGreaterThan(burstDelayMs(p));
  });
});
