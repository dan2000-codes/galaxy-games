/**
 * Ball physics (pure, tested): the ball against line walls, round posts and bumpers, and the
 * flippers (tapered capsules that sweep the ball along with their own motion).
 */
import { FLIPPER, GRAVITY, MAX_SPEED, RAMP } from './constants';

export interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
}

export interface Seg {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  /** Restitution (bounciness). */
  e: number;
  /** One-way wall: only blocks a ball on the side this normal points to. */
  oneWay?: [number, number];
}

export interface Flipper {
  px: number;
  py: number;
  /** Current angle (radians, y down: positive = pointing below horizontal for the left flipper). */
  angle: number;
  rest: number;
  up: number;
  /** Angular velocity this sub-step (rad/s). */
  omega: number;
  held: boolean;
}

export interface Contact {
  nx: number;
  ny: number;
  /** Normal speed of the impact (negative = moving into the surface). */
  vn: number;
}

export function closestOnSeg(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  return { x: ax + dx * t, y: ay + dy * t, t };
}

/** Pushes the ball out along the normal and bounces it. Returns the impact speed. */
function resolve(b: Ball, nx: number, ny: number, pen: number, e: number, friction = 0.015): number {
  b.x += nx * pen;
  b.y += ny * pen;
  const vn = b.vx * nx + b.vy * ny;
  if (vn < 0) {
    b.vx -= (1 + e) * vn * nx;
    b.vy -= (1 + e) * vn * ny;
    // a little friction along the surface
    const tx = -ny;
    const ty = nx;
    const vt = b.vx * tx + b.vy * ty;
    b.vx -= vt * friction * tx;
    b.vy -= vt * friction * ty;
  }
  return vn;
}

export function collideSeg(b: Ball, s: Seg, thickness = 0): Contact | null {
  const q = closestOnSeg(b.x, b.y, s.ax, s.ay, s.bx, s.by);
  const dx = b.x - q.x;
  const dy = b.y - q.y;
  const rr = b.r + thickness;
  const d2 = dx * dx + dy * dy;
  if (d2 >= rr * rr) return null;
  if (s.oneWay && (b.x - s.ax) * s.oneWay[0] + (b.y - s.ay) * s.oneWay[1] < 0) return null;
  const d = Math.sqrt(d2);
  let nx: number;
  let ny: number;
  if (d > 1e-6) {
    nx = dx / d;
    ny = dy / d;
  } else {
    // dead centre on the line: push out along its normal
    const lx = s.bx - s.ax;
    const ly = s.by - s.ay;
    const l = Math.hypot(lx, ly) || 1;
    nx = -ly / l;
    ny = lx / l;
  }
  const vn = resolve(b, nx, ny, rr - d, s.e);
  return { nx, ny, vn };
}

export function collideCircle(b: Ball, x: number, y: number, r: number, e: number): Contact | null {
  const dx = b.x - x;
  const dy = b.y - y;
  const rr = b.r + r;
  const d2 = dx * dx + dy * dy;
  if (d2 >= rr * rr) return null;
  const d = Math.sqrt(d2) || 1e-6;
  const nx = dx / d;
  const ny = dy / d;
  const vn = resolve(b, nx, ny, rr - d, e);
  return { nx, ny, vn };
}

/** Makes sure the ball leaves along the normal at at least `speed` (bumpers, slingshots). */
export function kick(b: Ball, c: Contact, speed: number) {
  const vn = b.vx * c.nx + b.vy * c.ny;
  if (vn < speed) {
    b.vx += (speed - vn) * c.nx;
    b.vy += (speed - vn) * c.ny;
  }
}

export function flipperTip(f: Flipper) {
  return { x: f.px + Math.cos(f.angle) * FLIPPER.length, y: f.py + Math.sin(f.angle) * FLIPPER.length };
}

/** Moves the flipper toward up / rest. */
export function stepFlipper(f: Flipper, dt: number) {
  const target = f.held ? f.up : f.rest;
  const speed = f.held ? FLIPPER.upSpeed : FLIPPER.downSpeed;
  const diff = target - f.angle;
  const step = Math.sign(diff) * Math.min(Math.abs(diff), speed * dt);
  f.angle += step;
  f.omega = step / dt;
}

/** The ball against a flipper: the flipper's surface speed at the contact point is passed on. */
export function collideFlipper(b: Ball, f: Flipper): Contact | null {
  const tip = flipperTip(f);
  const q = closestOnSeg(b.x, b.y, f.px, f.py, tip.x, tip.y);
  const fr = FLIPPER.r1 + (FLIPPER.r2 - FLIPPER.r1) * q.t;
  const dx = b.x - q.x;
  const dy = b.y - q.y;
  const rr = b.r + fr;
  const d2 = dx * dx + dy * dy;
  if (d2 >= rr * rr) return null;
  const d = Math.sqrt(d2) || 1e-6;
  const nx = dx / d;
  const ny = dy / d;
  b.x += nx * (rr - d);
  b.y += ny * (rr - d);
  // surface velocity of the flipper where it touches the ball: ω × r
  const cx = q.x + nx * fr - f.px;
  const cy = q.y + ny * fr - f.py;
  const fvx = -f.omega * cy;
  const fvy = f.omega * cx;
  const rvx = b.vx - fvx;
  const rvy = b.vy - fvy;
  const vn = rvx * nx + rvy * ny;
  if (vn < 0) {
    const e = FLIPPER.restitution;
    b.vx = fvx + rvx - (1 + e) * vn * nx;
    b.vy = fvy + rvy - (1 + e) * vn * ny;
  }
  return { nx, ny, vn };
}

/** Two balls bounce off each other (equal mass). */
export function collideBalls(a: Ball, b: Ball) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const rr = a.r + b.r;
  const d2 = dx * dx + dy * dy;
  if (d2 >= rr * rr || d2 === 0) return false;
  const d = Math.sqrt(d2);
  const nx = dx / d;
  const ny = dy / d;
  const pen = (rr - d) / 2;
  a.x -= nx * pen;
  a.y -= ny * pen;
  b.x += nx * pen;
  b.y += ny * pen;
  const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (rel < 0) {
    const j = -rel * 0.95;
    a.vx -= j * nx;
    a.vy -= j * ny;
    b.vx += j * nx;
    b.vy += j * ny;
  }
  return true;
}

export function clampSpeed(b: Ball) {
  const s = Math.hypot(b.vx, b.vy);
  if (s > MAX_SPEED) {
    b.vx *= MAX_SPEED / s;
    b.vy *= MAX_SPEED / s;
  }
}

// ------------------------------------------------------------------ ramps

/** A ramp's track, sampled densely along a smooth curve through its control points. */
export interface RampPath {
  x: number[];
  y: number[];
  z: number[];
  /** Distance travelled (3D) at each sample. */
  s: number[];
  length: number;
}

function catmull(p0: number, p1: number, p2: number, p3: number, t: number) {
  const t2 = t * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t2 * t);
}

export function buildRampPath(points: [number, number, number][], perSegment = 24): RampPath {
  const p: RampPath = { x: [], y: [], z: [], s: [], length: 0 };
  const n = points.length;
  for (let i = 0; i < n - 1; i++) {
    const a = points[Math.max(0, i - 1)]!;
    const b = points[i]!;
    const c = points[i + 1]!;
    const d = points[Math.min(n - 1, i + 2)]!;
    for (let k = 0; k < perSegment; k++) {
      const t = k / perSegment;
      p.x.push(catmull(a[0], b[0], c[0], d[0], t));
      p.y.push(catmull(a[1], b[1], c[1], d[1], t));
      p.z.push(Math.max(0, catmull(a[2], b[2], c[2], d[2], t)));
    }
  }
  const last = points[n - 1]!;
  p.x.push(last[0]);
  p.y.push(last[1]);
  p.z.push(last[2]);
  let s = 0;
  p.s.push(0);
  for (let i = 1; i < p.x.length; i++) {
    s += Math.hypot(p.x[i]! - p.x[i - 1]!, p.y[i]! - p.y[i - 1]!, p.z[i]! - p.z[i - 1]!);
    p.s.push(s);
  }
  p.length = s;
  return p;
}

/** Position and unit tangent (3D) at distance s along the track. */
export function rampAt(p: RampPath, s: number) {
  const S = p.s;
  let lo = 0;
  let hi = S.length - 1;
  s = Math.max(0, Math.min(p.length, s));
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (S[mid]! <= s) lo = mid;
    else hi = mid;
  }
  const seg = S[hi]! - S[lo]! || 1;
  const t = (s - S[lo]!) / seg;
  const dx = p.x[hi]! - p.x[lo]!;
  const dy = p.y[hi]! - p.y[lo]!;
  const dz = p.z[hi]! - p.z[lo]!;
  return {
    x: p.x[lo]! + dx * t,
    y: p.y[lo]! + dy * t,
    z: p.z[lo]! + dz * t,
    tx: dx / seg,
    ty: dy / seg,
    tz: dz / seg,
  };
}

/** A ball on a ramp: how far along, and how fast (negative = rolling back). */
export interface OnRamp {
  k: number;
  s: number;
  v: number;
}

/** Advances a ball along its ramp. 'end' = it made it to the exit, 'back' = it rolled back out. */
export function stepRamp(r: OnRamp, p: RampPath, h: number): 'on' | 'end' | 'back' {
  const a = rampAt(p, r.s);
  const acc = GRAVITY * a.ty - RAMP.gUp * a.tz - RAMP.friction * Math.sign(r.v);
  r.v += acc * h;
  r.s += r.v * h;
  if (r.s >= p.length) return 'end';
  if (r.s <= 0) return 'back';
  return 'on';
}
