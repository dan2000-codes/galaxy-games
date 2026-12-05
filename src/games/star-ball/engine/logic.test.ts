import { describe, expect, it } from 'vitest';
import { BALL_R, GRAVITY, STEP, SUBSTEPS } from './constants';
import { collideFlipper, collideSeg, stepFlipper, type Ball, type Seg } from './physics';
import { Rules } from './rules';
import { buildTable } from './table';

const ball = (x: number, y: number, vx = 0, vy = 0): Ball => ({ x, y, vx, vy, r: BALL_R });

describe('physics', () => {
  it('a ball bounces off a wall instead of passing through', () => {
    const wall: Seg = { ax: 0, ay: 100, bx: 200, by: 100, e: 0.5 };
    const b = ball(100, 50, 0, 2500); // full speed
    const dt = STEP / SUBSTEPS;
    for (let i = 0; i < 200; i++) {
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      collideSeg(b, wall);
    }
    expect(b.y).toBeLessThan(100);
    expect(b.vy).toBeLessThan(0);
  });

  it('a one-way gate blocks from one side only', () => {
    const gate: Seg = { ax: 0, ay: 100, bx: 100, by: 100, e: 0.3, oneWay: [0, -1] }; // blocks balls above it
    expect(collideSeg(ball(50, 95, 0, 100), gate)).not.toBeNull();
    expect(collideSeg(ball(50, 105, 0, -100), gate)).toBeNull();
  });

  it('a flipper swinging up launches a ball resting on it', () => {
    const t = buildTable();
    const f = t.flippers[0];
    const b = ball(f.px + 55, f.py + 14);
    f.held = true;
    const dt = STEP / SUBSTEPS;
    for (let i = 0; i < 60; i++) {
      stepFlipper(f, dt);
      b.vy += GRAVITY * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      collideFlipper(b, f);
    }
    expect(b.vy).toBeLessThan(-700); // flying up the table
  });

  it('every gap a ball has to roll through is wider than the ball', () => {
    const t = buildTable();
    // the orbit guide tops against the top arc (centre 250,340, radius 230)
    for (const p of t.posts.filter((p) => p.y === 300)) {
      const gap = 230 - Math.hypot(p.x - 250, p.y - 340) - p.r;
      expect(gap).toBeGreaterThan(BALL_R * 2 + 4);
    }
  });

  it('the inlane guides run smoothly onto the flipper pivots (no notch to get stuck in)', () => {
    const t = buildTable();
    const guide = t.walls.find((w) => w.color === '#ff4fd8')!.points;
    const end = guide.at(-1)!;
    const f = t.flippers[0];
    expect(Math.hypot(end[0] - f.px, end[1] - f.py)).toBeCloseTo(12, 3); // ends on the pivot's edge
  });

  it('the inlane is wide enough to roll past the slingshot corner', () => {
    const t = buildTable();
    const guide = t.walls.find((w) => w.color === '#ff4fd8')!.points;
    const [a, b] = [guide[1]!, guide[2]!];
    const c = t.slings[0]!.c;
    // distance from the sling's bottom corner post to the inlane slope
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const cross = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / len;
    expect(cross - 6).toBeGreaterThan(BALL_R * 2 + 2);
  });

  it('the plunger gate lets a launched ball out', () => {
    const t = buildTable();
    const b = ball(463, 400, 0, -1500);
    expect(collideSeg(b, t.gate)).toBeNull();
  });
});

describe('rules', () => {
  it('lighting S-T-A-R raises the bonus multiplier', () => {
    const r = new Rules();
    r.newGame();
    for (let i = 0; i < 4; i++) r.hit('lane', i);
    expect(r.mult).toBe(2);
    expect(r.lanes.every((l) => !l)).toBe(true);
  });

  it('the flippers rotate the lit lanes', () => {
    const r = new Rules();
    r.lanes = [true, false, false, false];
    r.rotateLanes(1);
    expect(r.lanes).toEqual([false, true, false, false]);
    r.rotateLanes(-1);
    r.rotateLanes(-1);
    expect(r.lanes).toEqual([false, false, false, true]);
  });

  it('a plunge into the blinking lane is a skill shot', () => {
    const r = new Rules();
    r.newGame();
    r.skillLive = true;
    expect(r.hit('lane', r.skillLane).some((a) => a.event === 'skill')).toBe(true);
    expect(r.skillLive).toBe(false);
  });

  it('dropping the constellation lights the jackpot, and the second one lights an extra ball', () => {
    const r = new Rules();
    r.newGame();
    for (let i = 0; i < 5; i++) r.hit('drop', i);
    expect(r.jackpotLit).toBe(true);
    expect(r.hit('hole').some((a) => a.event === 'jackpot')).toBe(true);
    for (let i = 0; i < 5; i++) r.hit('drop', i);
    expect(r.extraBallLit).toBe(true);
    r.hit('hole');
    expect(r.extraBalls).toBe(1);
  });

  it('warp drive doubles scoring', () => {
    const r = new Rules();
    r.newGame();
    for (let i = 0; i < 3; i++) r.hit('warp', i);
    expect(r.x2).toBeGreaterThan(0);
    const before = r.score;
    r.hit('sling');
    expect(r.score - before).toBe(220);
  });

  it('the third black hole starts multiball; then every black hole is a jackpot', () => {
    const r = new Rules();
    r.newGame();
    r.hit('hole');
    r.hit('hole');
    expect(r.hit('hole').some((a) => a.event === 'multiball')).toBe(true);
    expect(r.multiball).toBe(true);
    const j = r.hit('hole').find((a) => a.event === 'jackpot');
    expect(j?.points).toBe(250_000);
  });

  it('orbits back to back build a combo', () => {
    const r = new Rules();
    r.newGame();
    r.hit('orbit');
    expect(r.hit('orbit').some((a) => a.event === 'combo')).toBe(true);
    r.tick(5);
    r.hit('orbit');
    expect(r.combo).toBe(1);
  });

  it('bonus is multiplied at the end of the ball, and lost on a tilt', () => {
    const r = new Rules();
    r.newGame();
    r.bonus = 1000;
    r.mult = 3;
    expect(r.endBall().total).toBe(3000);
    r.newBall();
    r.bonus = 1000;
    r.tilted = true;
    expect(r.endBall().total).toBe(0);
    expect(r.hit('bumper')).toEqual([]);
  });

  it('three balls, plus extra balls', () => {
    const r = new Rules();
    r.newGame();
    r.extraBalls = 1;
    expect(r.nextBall()).toBe('again');
    expect(r.nextBall()).toBe('next');
    expect(r.nextBall()).toBe('next');
    expect(r.nextBall()).toBe('over');
  });
});
