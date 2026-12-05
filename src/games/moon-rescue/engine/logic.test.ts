import { describe, expect, it } from 'vitest';
import { BELT, DOCK_TOLERANCE, LANDER, PER_WAVE, SHIP, SURFACE, W } from './constants';
import { dockCheck, dockScore, groundY, makeLanes, makeTerrain, resolveBumps, smallestGap, touchdown, waveConfig } from './rules';

describe('terrain', () => {
  for (const seed of [1, 2, 3, 17, 99, 1234]) {
    it(`seed ${seed}: three flat pads on screen, apart, holding all the astronauts`, () => {
      const t = makeTerrain(seed, PER_WAVE);
      expect(t.pads).toHaveLength(SURFACE.pads);
      expect(t.pads.reduce((s, p) => s + p.waiting, 0)).toBe(PER_WAVE);
      t.pads.forEach((p, i) => {
        expect(p.x0).toBeGreaterThanOrEqual(10);
        expect(p.x1).toBeLessThanOrEqual(W - 10);
        expect(p.x1 - p.x0).toBe(SURFACE.padW);
        expect(groundY(t, (p.x0 + p.x1) / 2)).toBe(p.y);
        if (i) expect(p.x0).toBeGreaterThan(t.pads[i - 1]!.x1 + 20);
      });
      // the outline runs left to right across the whole screen and never pokes into the belt
      for (let i = 1; i < t.points.length; i++) expect(t.points[i]![0]).toBeGreaterThanOrEqual(t.points[i - 1]![0]);
      expect(t.points[0]![0]).toBe(0);
      expect(t.points.at(-1)![0]).toBe(W);
      for (const [, y] of t.points) expect(y).toBeGreaterThanOrEqual(SURFACE.peakY);
    });
  }
});

describe('touchdown', () => {
  const t = makeTerrain(5, PER_WAVE);
  const pad = t.pads[1]!;
  const cx = (pad.x0 + pad.x1) / 2;
  const onPad = pad.y - LANDER.feet;

  it('a gentle landing on a pad is safe', () => {
    const r = touchdown(t, cx, onPad, 10, 40);
    expect(r.kind).toBe('land');
    if (r.kind === 'land') expect(r.pad).toBe(pad);
  });
  it('coming down too fast, or sliding sideways, is a crash', () => {
    expect(touchdown(t, cx, onPad, 0, LANDER.landVy + 5).kind).toBe('crash');
    expect(touchdown(t, cx, onPad, LANDER.landVx + 5, 20).kind).toBe('crash');
  });
  it('hanging off the edge of a pad is not a landing', () => {
    expect(touchdown(t, pad.x0, onPad, 0, 20).kind).not.toBe('land');
  });
  it('above the ground nothing happens; hitting the hills is a crash', () => {
    expect(touchdown(t, cx, onPad - 30, 0, 200).kind).toBe('none');
    const x = 4;
    expect(touchdown(t, x + LANDER.halfW, groundY(t, x + LANDER.halfW), 0, 10).kind).toBe('crash');
  });
});

describe('docking', () => {
  const ship = 240;
  const y = SHIP.bottom + LANDER.top - 1;
  it('lined up with the bay docks; off-centre bumps the hull', () => {
    expect(dockCheck(ship + DOCK_TOLERANCE, y, ship)).toBe('dock');
    expect(dockCheck(ship + DOCK_TOLERANCE + 3, y, ship)).toBe('hull');
  });
  it('nothing happens below the ship or beside it', () => {
    expect(dockCheck(ship, SHIP.bottom + 40, ship)).toBe('below');
    expect(dockCheck(ship + SHIP.halfW + 30, y, ship)).toBe('below');
  });
  it('fuel left over is worth points', () => {
    expect(dockScore(42.6, 1000, 10)).toBe(1430);
  });
});

describe('the belt', () => {
  for (let wave = 1; wave <= 10; wave++) {
    it(`wave ${wave}: every lane leaves room to slip through`, () => {
      const lanes = makeLanes(wave, wave * 31);
      expect(lanes.length).toBe(waveConfig(wave).rows);
      for (const lane of lanes) {
        expect(smallestGap(lane)).toBeGreaterThanOrEqual(BELT.minGap - 1);
        expect(lane.y).toBeLessThan(SURFACE.peakY - 30);
        expect(lane.y).toBeGreaterThan(SHIP.bottom + 50);
      }
      // neighbouring lanes go opposite ways
      for (let i = 1; i < lanes.length; i++) expect(Math.sign(lanes[i]!.speed)).not.toBe(Math.sign(lanes[i - 1]!.speed));
    });
  }
  it('gets harder each wave, up to a limit', () => {
    const a = waveConfig(1);
    const b = waveConfig(4);
    expect(b.speedMax).toBeGreaterThan(a.speedMax);
    expect(b.fireEvery).toBeLessThan(a.fireEvery);
    expect(waveConfig(50).rows).toBe(5);
    expect(waveConfig(50).fireEvery).toBeGreaterThanOrEqual(1.3);
  });
  it('rocks in a lane each go at their own pace (same way, ±25%)', () => {
    for (const lane of makeLanes(3, 7)) {
      for (const it of lane.items) {
        expect(it.sp).toBeGreaterThanOrEqual(0.75);
        expect(it.sp).toBeLessThanOrEqual(1.25);
      }
      expect(new Set(lane.items.map((i) => i.sp.toFixed(3))).size).toBe(lane.items.length);
    }
  });
});

describe('rocks bumping', () => {
  it('a faster rock catching a slower one bounces off: they swap speeds and stop overlapping', () => {
    const a = { u: 100, r: 15, sp: 1.2 };
    const b = { u: 125, r: 15, sp: 0.8 };
    const bumps = resolveBumps([a, b], 60); // both moving right, a behind b and faster
    expect(bumps).toHaveLength(1);
    expect(a.sp).toBe(0.8);
    expect(b.sp).toBe(1.2);
    expect(b.u - a.u).toBeGreaterThanOrEqual(30);
  });
  it('touching rocks already moving apart are only separated, not swapped', () => {
    const a = { u: 100, r: 15, sp: 0.8 };
    const b = { u: 125, r: 15, sp: 1.2 };
    expect(resolveBumps([a, b], 60)).toHaveLength(0);
    expect(a.sp).toBe(0.8);
  });
  it('works across the wrap-around point', () => {
    const a = { u: BELT.span - 10, r: 15, sp: 1.2 };
    const b = { u: 10, r: 15, sp: 0.8 };
    expect(resolveBumps([a, b], 60)).toHaveLength(1);
    expect(a.sp).toBe(0.8);
  });
  it('a lane left running never ends up with rocks inside each other', () => {
    const lane = makeLanes(6, 3)[0]!;
    for (let step = 0; step < 6000; step++) {
      for (const it of lane.items) it.u = (it.u + lane.speed * it.sp * (1 / 60) + BELT.span) % BELT.span;
      resolveBumps(lane.items, lane.speed);
    }
    expect(smallestGap(lane)).toBeGreaterThanOrEqual(-1);
  });
});
