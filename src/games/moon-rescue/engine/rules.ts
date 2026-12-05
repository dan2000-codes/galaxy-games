/**
 * The game's rules as pure functions (no canvas, no clock), so they can be tested:
 * terrain and landing pads, the rock lanes, touchdown and docking checks, and difficulty per wave.
 */
import { BELT, DOCK_TOLERANCE, H, LANDER, SHIP, SURFACE, W } from './constants';

/** Small seeded random generator (same seed → same moon). */
export function rng(seed: number) {
  let s = (seed >>> 0) || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

export interface Pad {
  x0: number;
  x1: number;
  y: number;
  /** Astronauts still waiting here. */
  waiting: number;
}
export interface Terrain {
  /** Ground outline from x 0 to W, left to right. */
  points: [number, number][];
  pads: Pad[];
}

/** A wave's moon: rolling hills and craters with flat landing pads, astronauts shared between them. */
export function makeTerrain(seed: number, astronauts: number): Terrain {
  const r = rng(seed);
  const n = SURFACE.pads;
  // one pad in each third of the screen, kept away from the edges and each other
  const pads: Pad[] = [];
  for (let i = 0; i < n; i++) {
    const zone = W / n;
    const cx = zone * i + zone / 2 + (r() - 0.5) * (zone - SURFACE.padW - 50);
    const y = Math.round(SURFACE.padMinY + r() * (SURFACE.padMaxY - SURFACE.padMinY));
    pads.push({ x0: Math.round(cx - SURFACE.padW / 2), x1: Math.round(cx + SURFACE.padW / 2), y, waiting: 0 });
  }
  for (let a = 0; a < astronauts; a++) pads[a % n]!.waiting++;

  const points: [number, number][] = [];
  const hill = (x: number) => {
    const base = 640 + Math.sin(x * 0.021 + seed) * 22 + Math.sin(x * 0.057 + seed * 3) * 14;
    return base + (r() - 0.5) * 26;
  };
  let x = 0;
  for (const p of pads) {
    // rough ground up to the pad, rising into a ridge or dipping into a crater on the way
    while (x < p.x0 - 14) {
      const y = Math.max(SURFACE.peakY, Math.min(H - 14, hill(x)));
      points.push([x, Math.round(y)]);
      x += 14 + r() * 10;
    }
    // a lip on each side of the pad, then the pad itself
    points.push([p.x0 - 8, p.y - 4 - Math.round(r() * 10)]);
    points.push([p.x0, p.y], [p.x1, p.y]);
    points.push([p.x1 + 8, p.y - 4 - Math.round(r() * 10)]);
    x = p.x1 + 22;
  }
  while (x < W) {
    points.push([x, Math.round(Math.max(SURFACE.peakY, Math.min(H - 14, hill(x))))]);
    x += 14 + r() * 10;
  }
  points.push([W, Math.round(Math.max(SURFACE.peakY, Math.min(H - 14, hill(W))))]);
  // a couple of sharp peaks between the pads, for looks and for danger
  for (let i = 0; i < n - 1; i++) {
    const mid = (pads[i]!.x1 + pads[i + 1]!.x0) / 2;
    let best = -1;
    let d = Infinity;
    points.forEach(([px], k) => {
      if (Math.abs(px - mid) < d && px > pads[i]!.x1 + 12 && px < pads[i + 1]!.x0 - 12) {
        d = Math.abs(px - mid);
        best = k;
      }
    });
    if (best >= 0) points[best]![1] = Math.round(SURFACE.peakY + r() * 24);
  }
  return { points, pads };
}

/** Ground height under x (the outline, linearly interpolated). */
export function groundY(t: Terrain, x: number) {
  const pts = t.points;
  if (x <= pts[0]![0]) return pts[0]![1];
  for (let i = 1; i < pts.length; i++) {
    const [x1, y1] = pts[i]!;
    if (x <= x1) {
      const [x0, y0] = pts[i - 1]!;
      return x1 === x0 ? Math.min(y0, y1) : y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
    }
  }
  return pts[pts.length - 1]![1];
}

export type Touchdown = { kind: 'none' } | { kind: 'crash' } | { kind: 'land'; pad: Pad };

/**
 * Has a lander at (x, y), moving at (vx, vy), touched the moon?
 * Safe only with both feet on a pad and slow enough; any other contact is a crash.
 */
export function touchdown(t: Terrain, x: number, y: number, vx: number, vy: number): Touchdown {
  const feet = y + LANDER.feet;
  const hw = LANDER.halfW;
  const pad = t.pads.find((p) => x - hw + 3 >= p.x0 && x + hw - 3 <= p.x1);
  if (pad && feet >= pad.y) return vy <= LANDER.landVy && Math.abs(vx) <= LANDER.landVx ? { kind: 'land', pad } : { kind: 'crash' };
  // anywhere else: the feet, the hull's corners and its middle against the ground
  for (const [dx, dy] of [[-hw, LANDER.feet], [hw, LANDER.feet], [0, LANDER.feet], [-hw, 2], [hw, 2]] as const) {
    if (y + dy >= groundY(t, x + dx)) return { kind: 'crash' };
  }
  return { kind: 'none' };
}

export type Dock = 'below' | 'dock' | 'hull';
/** The lander's top has reached the mothership's underside: is it lined up with the bay? */
export function dockCheck(x: number, y: number, shipX: number): Dock {
  if (y - LANDER.top > SHIP.bottom) return 'below';
  if (Math.abs(x - shipX) > SHIP.halfW + LANDER.halfW) return 'below'; // beside the ship, not under it
  return Math.abs(x - shipX) <= DOCK_TOLERANCE ? 'dock' : 'hull';
}

export interface Wave {
  rows: number;
  /** Things per lane. */
  perRow: number;
  speedMin: number;
  speedMax: number;
  /** Average seconds between an alien's shots. */
  fireEvery: number;
  boltSpeed: number;
  shipSpeed: number;
  /** Falling meteors on the way down (seconds between them; 0 = none). */
  meteorEvery: number;
}

export function waveConfig(wave: number): Wave {
  const w = Math.max(1, wave);
  return {
    rows: Math.min(5, 3 + Math.ceil(w / 2)),
    perRow: Math.min(5, 3 + Math.floor((w - 1) / 2)),
    speedMin: Math.min(120, 34 + 9 * w),
    speedMax: Math.min(200, 66 + 15 * w),
    fireEvery: Math.max(1.6, 6.5 - 0.6 * w),
    boltSpeed: Math.min(290, 150 + 18 * w),
    shipSpeed: Math.min(95, 26 + 10 * w),
    meteorEvery: w < 2 ? 0 : Math.max(2.2, 7 - w),
  };
}

export function rowY(i: number) {
  return BELT.firstRow + i * BELT.rowGap;
}

/** Something drifting along a lane. `sp` scales the lane's speed: each rock goes at its own pace. */
export interface LaneItem {
  u: number;
  r: number;
  sp: number;
}

export interface Lane {
  y: number;
  /** px/s, negative = leftwards. */
  speed: number;
  /** Positions along the lane (0..span) and sizes of what's in it. */
  items: LaneItem[];
}

/** Lays out a wave's lanes: alternating directions, things evenly spread so a gap always comes round. */
export function makeLanes(wave: number, seed: number): Lane[] {
  const cfg = waveConfig(wave);
  const r = rng(seed * 7 + 3);
  const lanes: Lane[] = [];
  for (let i = 0; i < cfg.rows; i++) {
    const dir = i % 2 ? -1 : 1;
    const speed = dir * (cfg.speedMin + r() * (cfg.speedMax - cfg.speedMin));
    const n = Math.max(1, cfg.perRow - (r() < 0.3 ? 1 : 0));
    const spacing = BELT.span / n;
    const items: Lane['items'] = [];
    const start = r() * BELT.span;
    for (let k = 0; k < n; k++) {
      const rad = 11 + r() * 6;
      const slack = Math.max(0, (spacing - 2 * 17 - BELT.minGap) / 2);
      items.push({ u: (start + k * spacing + (r() - 0.5) * 2 * slack + BELT.span) % BELT.span, r: rad, sp: 0.75 + r() * 0.5 });
    }
    lanes.push({ y: rowY(i), speed, items });
  }
  return lanes;
}

/** Screen x of a lane position (lanes wrap: -40 … W + 40). */
export function laneX(u: number) {
  return u - 40;
}

/** Smallest clear space between neighbours in a lane, edge to edge, all the way round. */
export function smallestGap(lane: Lane) {
  const s = [...lane.items].sort((a, b) => a.u - b.u);
  let min = Infinity;
  for (let i = 0; i < s.length; i++) {
    const a = s[i]!;
    const b = s[(i + 1) % s.length]!;
    const d = (b.u - a.u + BELT.span) % BELT.span || BELT.span;
    min = Math.min(min, d - a.r - b.r);
  }
  return min;
}

/** Points for docking with a passenger. */
export function dockScore(fuel: number, base: number, perFuel: number) {
  return base + Math.round(Math.max(0, fuel)) * perFuel;
}

/** Signed distance from a to b along a lane, the short way round (-span/2 … span/2). */
function laneDelta(a: number, b: number) {
  const d = (((b - a) % BELT.span) + BELT.span) % BELT.span;
  return d > BELT.span / 2 ? d - BELT.span : d;
}

/**
 * Rocks in a lane go at different speeds, so they catch each other up: when two touch while
 * closing in, they bounce apart (swap speeds). Returns where each bump happened (lane positions).
 */
export function resolveBumps(items: LaneItem[], speed: number) {
  const bumps: number[] = [];
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i]!;
      const b = items[j]!;
      const d = laneDelta(a.u, b.u);
      const min = a.r + b.r;
      if (Math.abs(d) >= min) continue;
      const closing = (b.sp - a.sp) * speed * d < 0;
      if (closing) [a.sp, b.sp] = [b.sp, a.sp];
      const push = (min - Math.abs(d)) / 2 + 0.01;
      const s = d >= 0 ? 1 : -1;
      a.u = (((a.u - s * push) % BELT.span) + BELT.span) % BELT.span;
      b.u = (((b.u + s * push) % BELT.span) + BELT.span) % BELT.span;
      if (closing) bumps.push(a.u + s * a.r);
    }
  }
  return bumps;
}
