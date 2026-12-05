/**
 * The Star Ball table layout (pure data). Coordinates are the virtual 500×960 screen; the
 * playfield is symmetric about x = 233 (the plunger lane is on the right, x 446–480).
 *
 *            ╭──────── orbit ────────╮
 *            │   S   T   A   R       │   top rollover lanes
 *   left     │  ◉ bumpers ◉          │   right
 *   orbit ▶ ║│      ◉                │║ ◀ orbit     ║ = spinner (left) / plunger gate (right)
 *   drop     ▌      (black hole)     ▐  WARP targets
 *   targets  ▌                       ▐
 *            ◣ sling          sling ◢
 *             ╲__flipper  flipper__╱   plunger lane ▮
 */
import { BALL_R, FLIPPER } from './constants';
import type { Flipper, Seg } from './physics';

export const CX = 233;
const mirror = (x: number) => 2 * CX - x;

export interface Post {
  x: number;
  y: number;
  r: number;
}
export interface Bumper {
  x: number;
  y: number;
  r: number;
  /** Planet colours: body, highlight. */
  color: string;
  glow: string;
}
export interface Sling {
  /** Triangle corners; a→c is the kicker face. */
  a: [number, number];
  b: [number, number];
  c: [number, number];
  side: -1 | 1;
}
export interface Target {
  ax: number;
  ay: number;
  bx: number;
  by: number;
}
export type SensorKind = 'lane' | 'inlane' | 'outlane' | 'orbit';
export interface Sensor {
  kind: SensorKind;
  index: number;
  x: number;
  y: number;
  r: number;
}

/** Points along the top arc (centre 250,340, radius 230), from the left wall over to the right. */
function arc(n: number): [number, number][] {
  const pts: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const a = Math.PI + (i / n) * Math.PI;
    pts.push([250 + Math.cos(a) * 230, 340 + Math.sin(a) * 230]);
  }
  return pts;
}

function poly(points: [number, number][], e: number): Seg[] {
  const out: Seg[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [ax, ay] = points[i]!;
    const [bx, by] = points[i + 1]!;
    out.push({ ax, ay, bx, by, e });
  }
  return out;
}

export const LEFT_PIVOT: [number, number] = [148, 842];

/** The point where a line from `from` just grazes the top of a circle (centre c, radius r). */
export function tangentTo(from: [number, number], c: [number, number], r: number): [number, number] {
  const dx = c[0] - from[0];
  const dy = c[1] - from[1];
  const d = Math.hypot(dx, dy);
  const a = Math.atan2(dy, dx) - Math.asin(r / d);
  const len = Math.sqrt(d * d - r * r);
  return [from[0] + Math.cos(a) * len, from[1] + Math.sin(a) * len];
}

export interface Table {
  /** Neon walls, grouped by colour for drawing. */
  walls: { segs: Seg[]; color: string; points: [number, number][] }[];
  gate: Seg;
  posts: Post[];
  bumpers: Bumper[];
  slings: Sling[];
  drops: Target[];
  warps: Target[];
  sensors: Sensor[];
  spinner: Target;
  hole: { x: number; y: number; r: number };
  flippers: [Flipper, Flipper];
  /** Constellation art: one star per drop target, joined in this order. */
  constellation: [number, number][];
}

export function buildTable(): Table {
  const outer: [number, number][] = [[20, 970], [20, 340], ...arc(48).slice(1, -1), [480, 340], [480, 970]];
  const laneWall: [number, number][] = [[446, 970], [446, 392]];
  const plungerFloor: [number, number][] = [[446, 940], [480, 940]];
  // Orbit lane guides. The lane's mouth faces the flippers (shots go in), and a deflector under it
  // turns a ball coming back down toward the inlane instead of the outlane.
  // (Tops low enough to leave a full ball's width between them and the top arc.)
  const leftGuide: [number, number][] = [[62, 300], [62, 590]];
  const leftDeflect: [number, number][] = [[20, 612], [56, 652]];
  const rightGuide: [number, number][] = [[mirror(62), 300], [mirror(62), 590]];
  const rightDeflect: [number, number][] = [[446, 612], [mirror(56), 652]];
  // Inlane guides lead down onto the flippers: the slope ends exactly tangent to the flipper's
  // pivot, so the ball rolls straight on instead of settling into a notch.
  const bend: [number, number] = [52, 770];
  const leftInlane: [number, number][] = [[52, 690], bend, tangentTo(bend, LEFT_PIVOT, FLIPPER.r1)];
  const rightInlane: [number, number][] = leftInlane.map(([x, y]) => [mirror(x), y]);
  // top lane guides
  const laneGuides = [145, 189, 233, 277, 321].map((x) => [[x, 175], [x, 212]] as [number, number][]);

  const walls = [
    { points: outer, color: '#5ff3f0', segs: poly(outer, 0.35) },
    { points: laneWall, color: '#5ff3f0', segs: poly(laneWall, 0.3) },
    { points: plungerFloor, color: '#5ff3f0', segs: poly(plungerFloor, 0.05) },
    { points: leftGuide, color: '#9d8cff', segs: poly(leftGuide, 0.4) },
    { points: rightGuide, color: '#9d8cff', segs: poly(rightGuide, 0.4) },
    { points: leftDeflect, color: '#9d8cff', segs: poly(leftDeflect, 0.3) },
    { points: rightDeflect, color: '#9d8cff', segs: poly(rightDeflect, 0.3) },
    { points: leftInlane, color: '#ff4fd8', segs: poly(leftInlane, 0.3) },
    { points: rightInlane, color: '#ff4fd8', segs: poly(rightInlane, 0.3) },
    ...laneGuides.map((p) => ({ points: p, color: '#ffdd33', segs: poly(p, 0.4) })),
  ];

  // One-way gate at the top of the plunger lane: lets the launched ball out, never back in.
  const gate: Seg = { ax: 446, ay: 392, bx: 480, by: 352, e: 0.3, oneWay: [-0.762, -0.648] };

  const slingL: Sling = { a: [92, 690], b: [92, 760], c: [130, 782], side: -1 };
  const slingR: Sling = { a: [mirror(92), 690], b: [mirror(92), 760], c: [mirror(130), 782], side: 1 };

  const posts: Post[] = [
    ...[slingL, slingR].flatMap((s) => [s.a, s.b, s.c].map(([x, y]) => ({ x, y, r: 6 }))),
    ...laneGuides.map(([[x, y]]) => ({ x: x!, y: y!, r: 4 })),
    { x: 62, y: 300, r: 5 },
    { x: mirror(62), y: 300, r: 5 },
    { x: 62, y: 590, r: 5 },
    { x: mirror(62), y: 590, r: 5 },
    { x: 56, y: 652, r: 4 },
    { x: mirror(56), y: 652, r: 4 },
  ];

  const bumpers: Bumper[] = [
    { x: 180, y: 290, r: 24, color: '#ff9a3d', glow: '#ffcc55' },
    { x: 286, y: 290, r: 24, color: '#4fb4ff', glow: '#9fe8ff' },
    { x: CX, y: 370, r: 24, color: '#b28cff', glow: '#ff4fd8' },
  ];

  const drops: Target[] = Array.from({ length: 5 }, (_, i) => ({ ax: 66, ay: 446 + i * 27, bx: 66, by: 468 + i * 27 }));
  const warps: Target[] = Array.from({ length: 3 }, (_, i) => ({ ax: mirror(66), ay: 458 + i * 36, bx: mirror(66), by: 484 + i * 36 }));

  const sensors: Sensor[] = [
    ...[167, 211, 255, 299].map((x, i) => ({ kind: 'lane' as const, index: i, x, y: 196, r: 9 })),
    { kind: 'inlane', index: 0, x: 72, y: 722, r: 9 },
    { kind: 'inlane', index: 1, x: mirror(72), y: 722, r: 9 },
    { kind: 'outlane', index: 0, x: 36, y: 745, r: 9 },
    { kind: 'outlane', index: 1, x: mirror(36), y: 745, r: 9 },
    { kind: 'orbit', index: 0, x: 41, y: 345, r: 12 },
    { kind: 'orbit', index: 1, x: mirror(41), y: 345, r: 12 },
  ];

  const makeFlipper = (px: number, side: -1 | 1): Flipper => {
    const rest = side < 0 ? FLIPPER.rest : Math.PI - FLIPPER.rest;
    const up = side < 0 ? -FLIPPER.up : Math.PI + FLIPPER.up;
    return { px, py: LEFT_PIVOT[1], angle: rest, rest, up, omega: 0, held: false };
  };

  return {
    walls,
    gate,
    posts,
    bumpers,
    slings: [slingL, slingR],
    drops,
    warps,
    sensors,
    spinner: { ax: 20 + BALL_R * 0.2, ay: 390, bx: 62, by: 390 },
    hole: { x: CX, y: 492, r: 14 },
    flippers: [makeFlipper(LEFT_PIVOT[0], -1), makeFlipper(mirror(LEFT_PIVOT[0]), 1)],
    constellation: [
      [128, 590],
      [170, 622],
      [214, 596],
      [258, 632],
      [306, 604],
    ],
  };
}

