import { describe, expect, it } from 'vitest';
import { ARENA_ROWS, COLS, TILE } from './constants';
import { generateLevel, isBig, solidAt } from './level';
import { MAX_BOMBS, MAX_LEVEL, MAX_OPTIONS, applyPickup, armsAfterDeath, medalValue, newArms, spreadPattern } from './weapons';

describe('weapons', () => {
  it('a weapon capsule switches type and raises the level', () => {
    const a = applyPickup(newArms(), 'laser').arms;
    expect(a.type).toBe('laser');
    expect(a.level).toBe(2);
  });

  it('levels cap at the maximum, and a capsule beyond that is reported as maxed', () => {
    let a = newArms();
    for (let i = 0; i < 10; i++) a = applyPickup(a, 'spread').arms;
    expect(a.level).toBe(MAX_LEVEL);
    expect(applyPickup(a, 'spread').maxed).toBe(true);
    expect(applyPickup(a, 'homing').maxed).toBe(false); // switching type is still worth something
  });

  it('bombs and options cap', () => {
    let a = newArms();
    for (let i = 0; i < 10; i++) a = applyPickup(applyPickup(a, 'bomb').arms, 'option').arms;
    expect(a.bombs).toBe(MAX_BOMBS);
    expect(a.options).toBe(MAX_OPTIONS);
  });

  it('dying costs a level and the options, but refills bombs', () => {
    const a = armsAfterDeath({ type: 'homing', level: 4, options: 2, bombs: 0 });
    expect(a).toEqual({ type: 'homing', level: 3, options: 0, bombs: 3 });
    expect(armsAfterDeath({ ...a, level: 1 }).level).toBe(1);
  });

  it('spread gets wider with each level', () => {
    for (let l = 2; l <= MAX_LEVEL; l++) expect(spreadPattern(l).length).toBeGreaterThan(spreadPattern(l - 1).length);
  });

  it('medal values climb, then hold', () => {
    expect(medalValue(0)).toBeLessThan(medalValue(3));
    expect(medalValue(99)).toBe(medalValue(50));
  });
});

describe('level generation', () => {
  it('is deterministic for a seed', () => {
    const a = generateLevel(0, 0, 1234);
    const b = generateLevel(0, 0, 1234);
    expect(a.rows.map((r) => r.join('')).join()).toBe(b.rows.map((r) => r.join('')).join());
    expect(a.ground).toEqual(b.ground);
    expect(a.waves).toEqual(b.waves);
  });

  it('places every ground target on the hull, without overlaps', () => {
    for (const seed of [1, 2, 3, 99]) {
      const lvl = generateLevel(seed % 3, seed % 4, seed);
      expect(lvl.ground.length).toBeGreaterThan(20);
      const seen = new Set<string>();
      for (const g of lvl.ground) {
        const cells = isBig(g.kind)
          ? [[g.x / TILE - 1, g.p / TILE - 1], [g.x / TILE, g.p / TILE - 1], [g.x / TILE - 1, g.p / TILE], [g.x / TILE, g.p / TILE]]
          : [[Math.floor(g.x / TILE), Math.floor(g.p / TILE)]];
        for (const [c, r] of cells) {
          expect(solidAt(lvl.rows, c!, r!)).toBe(true);
          const k = `${c},${r}`;
          expect(seen.has(k)).toBe(false);
          seen.add(k);
        }
      }
    }
  });

  it('schedules waves in order, with capsule carriers, all before the boss', () => {
    const lvl = generateLevel(1, 2, 42);
    for (let i = 1; i < lvl.waves.length; i++) expect(lvl.waves[i]!.at).toBeGreaterThan(lvl.waves[i - 1]!.at);
    expect(lvl.waves.some((w) => w.kind === 'carrier')).toBe(true);
    expect(lvl.waves.at(-1)!.at).toBeLessThan(lvl.bossAt);
  });

  it('ends with a solid boss arena', () => {
    const lvl = generateLevel(0, 0, 7);
    const arena = lvl.rows.slice(-ARENA_ROWS);
    for (const row of arena) expect(row.slice(1, COLS - 1).every((v) => v !== 0)).toBe(true);
  });
});
