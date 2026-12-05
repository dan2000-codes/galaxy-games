/**
 * Star Ball: the machine. Runs the physics, reports switches to the rules, and turns awards into
 * light shows, display messages, sounds and effects. Drawing lives in render.ts.
 *
 *   attract (self-playing demo) ──start──▶ play ──all balls drained──▶ tally (bonus count)
 *                                           ▲                              │
 *                                           └──── next ball / shoot again ─┤
 *                                                                          ▼
 *                                                                      gameover ──▶ attract
 */
import type { Sound } from './audio';
import { BALL_R, BALL_SAVE, GRAVITY, H, MULTIBALL_SAVE, PLUNGER, RAMP, STEP, SUBSTEPS } from './constants';
import { Dmd, type DmdMessage } from './dmd';
import { Fx, PALETTE } from './fx';
import type { Input } from './input';
import { Overlay } from './overlay';
import { clampSpeed, collideBalls, collideCircle, collideFlipper, collideSeg, kick, rampAt, stepFlipper, stepRamp, type Ball, type OnRamp } from './physics';
import { MISSIONS, Rules, type Award } from './rules';
import type { Scene3D } from './scene3d';
import { PLANET_COLORS, buildTable, type Sensor } from './table';

export type State = 'attract' | 'play' | 'tally' | 'gameover';

export interface BallState extends Ball {
  /** Height above the table (on a ramp). */
  z: number;
  ramp: OnRamp | null;
  /** Can't enter a ramp again until this runs out (just rolled back out of one). */
  noRamp: number;
  trail: { x: number; y: number; z: number }[];
  /** Seconds left inside the black hole (0 = free). */
  captured: number;
  capAngle: number;
  capR: number;
  /** Can't be swallowed again until this runs out (just kicked out). */
  noCapture: number;
  /** Sensors the ball is over right now (so each pass counts once). */
  inside: Set<number>;
  still: number;
}

const HI_KEY = 'star-ball:hi';
const loadHi = () => {
  try {
    return Number(localStorage.getItem(HI_KEY)) || 1_000_000;
  } catch {
    return 1_000_000;
  }
};
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const fmt = (n: number) => n.toLocaleString('en-US');

/** Swallows every call: the attract-mode demo plays silently. */
const SILENT = new Proxy({}, { get: () => () => {} }) as Sound;

export class Game {
  state: State = 'attract';
  touch = false;
  paused = false;
  t = 0;

  readonly table = buildTable();
  readonly rules = new Rules();
  readonly fx = new Fx();
  readonly dmd = new Dmd();
  private readonly overlay = new Overlay();
  /** The 3D view (set by start.ts once its canvas exists). */
  scene: Scene3D | null = null;
  balls: BallState[] = [];

  plunger = 0;
  private pulling = false;
  bumperFlash = [0, 0, 0];
  slingFlash = [0, 0];
  flipFlash = [0, 0];
  laneFlash = 0;
  warpFlash = 0;
  /** Drop targets physically down (they pop back up a moment after the bank is complete). */
  dropDown = [false, false, false, false, false];
  dropAnim = [0, 0, 0, 0, 0];
  constellationT = 0;
  spinner = { angle: 0, speed: 0, acc: 0 };
  holeGlow = 0;
  lightShow = 0;
  ballSave = 0;
  private saveArmed = false;
  private autoLaunch = 0;
  private launchT = 0;
  private holdMultiball = false;
  tiltMeter = 0;
  hi = loadHi();
  lastScore = 0;
  tally: { bonus: number; mult: number; total: number; t: number } | null = null;
  private overT = 0;
  private cooldown = new Map<string, number>();
  private demoFlip = [0, 0];
  private demoCharge = 0;
  private attractT = 0;

  constructor(
    private readonly input: Input,
    private readonly sound: Sound,
  ) {
    this.startAttract();
  }

  /** Sound, unless the demo is playing. */
  private get sfx(): Sound {
    return this.state === 'attract' ? SILENT : this.sound;
  }

  // ================================================================== flow

  private startAttract() {
    this.state = 'attract';
    this.rules.newGame();
    this.balls = [];
    this.dmd.clear();
    this.attractT = 0;
    this.serveBall();
  }

  private newGame() {
    this.rules.newGame();
    this.balls = [];
    this.autoLaunch = 0;
    this.tiltMeter = 0;
    this.dropDown.fill(false);
    this.state = 'play';
    this.dmd.clear();
    this.serveBall();
    this.say({ title: 'BALL 1', sub: this.touch ? 'HOLD RIGHT SIDE · RELEASE TO LAUNCH' : 'HOLD SPACE · RELEASE TO LAUNCH', dur: 3, style: 'flash' });
    this.sound.bigEvent();
  }

  private serveBall() {
    this.balls.push(this.newBall(PLUNGER.x, PLUNGER.rest));
    this.saveArmed = true;
  }

  private newBall(x: number, y: number): BallState {
    return { x, y, z: 0, vx: 0, vy: 0, r: BALL_R, ramp: null, noRamp: 0, trail: [], captured: 0, capAngle: 0, capR: 0, noCapture: 0, inside: new Set(), still: 0 };
  }

  private say(m: DmdMessage) {
    if (this.state !== 'attract') this.dmd.show(m);
  }

  togglePause() {
    if (this.state === 'attract') return;
    this.paused = !this.paused;
  }

  autoPause() {
    if (this.state === 'play' && !this.paused) this.paused = true;
  }

  // ================================================================== update

  update(dt: number) {
    const i = this.input;
    if (this.paused) {
      if (i.consume('KeyP') || i.tapped) this.paused = false;
      i.endStep();
      return;
    }
    this.t += dt;
    this.fx.update(dt);
    this.dmd.update(dt);
    this.decay(dt);

    switch (this.state) {
      case 'attract':
        this.attractT += dt;
        this.demoControls(dt);
        this.physics();
        if (i.consume('Enter', 'Space') || i.tapped) this.newGame();
        break;
      case 'play':
        this.award(this.rules.tick(dt), 233, 480);
        if (i.consume('KeyP')) this.paused = true;
        this.controls(dt);
        this.physics();
        break;
      case 'tally':
        this.flippers(false, false);
        this.physics();
        this.updateTally(dt);
        break;
      case 'gameover':
        this.overT += dt;
        this.flippers(false, false);
        if (this.overT > 2.5 && (i.consume('Enter', 'Space') || i.tapped)) this.newGame();
        else if (this.overT > 12) this.startAttract();
        break;
    }
    i.endStep();
  }

  private decay(dt: number) {
    const k = (v: number, rate: number) => Math.max(0, v - dt * rate);
    this.bumperFlash = this.bumperFlash.map((v) => k(v, 5));
    this.slingFlash = this.slingFlash.map((v) => k(v, 6));
    this.flipFlash = this.flipFlash.map((v) => k(v, 4));
    this.laneFlash = k(this.laneFlash, 1);
    this.warpFlash = k(this.warpFlash, 1);
    this.constellationT = k(this.constellationT, 1);
    this.holeGlow = k(this.holeGlow, 1.5);
    this.lightShow = k(this.lightShow, 1);
    this.ballSave = k(this.ballSave, 1);
    this.tiltMeter = k(this.tiltMeter, 0.35);
    for (const [key, v] of this.cooldown) this.cooldown.set(key, v - dt);
    this.dropAnim = this.dropAnim.map((v, n) => (this.dropDown[n] ? Math.min(1, v + dt * 8) : Math.max(0, v - dt * 6)));
    // spinner
    const sp = this.spinner;
    sp.angle += sp.speed * dt;
    sp.acc += Math.abs(sp.speed) * dt;
    while (sp.acc > Math.PI) {
      sp.acc -= Math.PI;
      this.award(this.rules.hit('spinner'), 41, 390);
      this.sfx.spinner();
    }
    sp.speed *= Math.pow(0.15, dt);
    if (Math.abs(sp.speed) < 0.5) sp.speed = 0;
  }

  private ready(key: string, gap: number) {
    if ((this.cooldown.get(key) ?? 0) > 0) return false;
    this.cooldown.set(key, gap);
    return true;
  }

  private flippers(left: boolean, right: boolean) {
    const fl = this.table.flippers;
    [left, right].forEach((held, k) => {
      const f = fl[k]!;
      if (held && !f.held) {
        this.sfx.flipper();
        this.flipFlash[k] = 1;
        if (this.state === 'play') this.rules.rotateLanes(k ? 1 : -1);
      }
      f.held = held;
    });
  }

  /** A ball sitting in the shooter lane, ready to launch. */
  private shooterBall() {
    return this.balls.find((b) => !b.captured && !b.ramp && b.x > 446 && b.y > PLUNGER.rest - 30 && Math.abs(b.vy) < 40);
  }

  private controls(dt: number) {
    const i = this.input;
    const tilted = this.rules.tilted;
    const left = !tilted && (i.isDown('ArrowLeft', 'KeyZ', 'ShiftLeft') || i.side(-1));
    const right = !tilted && (i.isDown('ArrowRight', 'Slash', 'ShiftRight') || i.side(1));
    this.flippers(left, right);

    const sb = this.shooterBall();
    const pull = !!sb && (i.isDown('Space', 'ArrowDown', 'Enter') || i.side(1));
    if (sb && this.autoLaunch === 0 && pull) {
      this.plunger = Math.min(1, this.plunger + dt / PLUNGER.chargeTime);
      this.pulling = true;
      if (this.plunger < 1) this.sound.plungerPull();
    } else if (this.pulling && sb) {
      this.launch(sb, this.plunger);
      this.pulling = false;
    } else {
      this.pulling = false;
      this.plunger = Math.max(0, this.plunger - dt * 6);
    }
    this.serveAuto(dt);

    if (i.consume('ArrowUp', 'KeyN')) this.nudge();
  }

  /** Balls queued for automatic launch (multiball, ball saves). */
  private serveAuto(dt: number) {
    if (this.autoLaunch <= 0) return;
    const sb = this.shooterBall();
    if (!sb) {
      if (!this.balls.some((b) => b.x > 446 && b.y > 700)) this.balls.push(this.newBall(PLUNGER.x, PLUNGER.rest));
      this.launchT = 0.5;
      return;
    }
    this.plunger = Math.min(1, this.plunger + dt * 3);
    if ((this.launchT -= dt) <= 0) {
      this.autoLaunch--;
      this.launch(sb, rand(0.85, 0.95), true);
    }
  }

  private launch(b: BallState, power: number, auto = false) {
    b.vy = -(PLUNGER.min + (PLUNGER.max - PLUNGER.min) * power);
    b.vx = 0;
    this.plunger = 0;
    this.sfx.launch(power);
    this.fx.glow(b.x, b.y + 12, '#5ff3f0', 30, 0.3);
    this.fx.sparks(b.x, b.y + 14, '#5ff3f0', 10, 200, 0.4);
    if (!auto && this.saveArmed) {
      this.saveArmed = false;
      this.ballSave = BALL_SAVE;
      this.rules.skillLive = true;
    }
  }

  private nudge() {
    if (this.rules.tilted) return;
    for (const b of this.balls) {
      if (b.captured) continue;
      b.vx += rand(-90, 90);
      b.vy -= 140;
    }
    this.fx.shake(0.35);
    this.sound.nudge();
    this.tiltMeter += 1;
    if (this.tiltMeter > 3) {
      this.rules.tilted = true;
      this.flippers(false, false);
      this.dmd.show({ title: 'TILT', sub: 'BONUS LOST', color: '#ff4f4f', dur: 4, style: 'flash', urgent: true });
      this.sound.tilt();
      this.fx.flashScreen(0.4, '#ff2020');
    } else if (this.tiltMeter > 2) this.dmd.show({ title: 'DANGER', color: '#ff4f4f', dur: 1.2, style: 'flash', urgent: true });
  }

  /** Attract mode: a ball that plays itself. */
  private demoControls(dt: number) {
    const fl = this.table.flippers;
    const held = [false, false];
    for (let k = 0; k < 2; k++) {
      this.demoFlip[k]! -= dt;
      const f = fl[k]!;
      const mx = f.px + (k ? -40 : 40);
      for (const b of this.balls)
        // flip at balls coming down onto the flipper (a ball at rest is let roll first)
        if (!b.captured && b.vy > 40 && Math.abs(b.x - mx) < 42 && b.y > f.py - 50 && b.y < f.py + 8) this.demoFlip[k] = 0.16;
      held[k] = this.demoFlip[k]! > 0;
    }
    this.flippers(held[0]!, held[1]!);
    const sb = this.shooterBall();
    if (sb) {
      this.demoCharge += dt;
      this.plunger = Math.min(1, this.demoCharge / PLUNGER.chargeTime);
      if (this.demoCharge > 1.4) {
        this.launch(sb, rand(0.75, 1));
        this.demoCharge = 0;
      }
    } else this.demoCharge = 0;
    this.serveAuto(dt);
  }

  // ================================================================== physics

  private physics() {
    const h = STEP / SUBSTEPS;
    const T = this.table;
    const tilted = this.rules.tilted;
    for (let s = 0; s < SUBSTEPS; s++) {
      for (const f of T.flippers) stepFlipper(f, h);
      for (const b of this.balls) {
        if (b.captured) continue;
        if (b.ramp) {
          this.rideRamp(b, h);
          continue;
        }
        const py = b.y;
        b.vy += GRAVITY * h;
        b.x += b.vx * h;
        b.y += b.vy * h;
        for (const w of T.walls) for (const seg of w.segs) collideSeg(b, seg);
        collideSeg(b, T.gate);
        for (const p of T.posts) collideCircle(b, p.x, p.y, p.r, 0.5);
        // pop bumpers
        T.bumpers.forEach((bp, k) => {
          const c = collideCircle(b, bp.x, bp.y, bp.r, 0.5);
          if (!c) return;
          if (!tilted) kick(b, c, 820);
          if (this.ready(`bump${k}`, 0.06)) this.onBumper(k);
        });
        // slingshots: two passive sides and a kicker face
        T.slings.forEach((sl, k) => {
          collideSeg(b, { ax: sl.a[0], ay: sl.a[1], bx: sl.b[0], by: sl.b[1], e: 0.4 });
          collideSeg(b, { ax: sl.b[0], ay: sl.b[1], bx: sl.c[0], by: sl.c[1], e: 0.4 });
          const c = collideSeg(b, { ax: sl.a[0], ay: sl.a[1], bx: sl.c[0], by: sl.c[1], e: 0.5 });
          if (c && c.vn < -120 && !tilted && this.ready(`sling${k}`, 0.1)) {
            kick(b, c, 720);
            this.onSling(k, b);
          }
        });
        // drop targets
        T.drops.forEach((d, k) => {
          if (this.dropDown[k]) return;
          const c = collideSeg(b, { ...d, e: 0.3 }, 3);
          if (c && c.vn < -40) this.onDrop(k);
        });
        T.warps.forEach((d, k) => {
          const c = collideSeg(b, { ...d, e: 0.55 }, 3);
          if (c && c.vn < -60 && this.ready(`warp${k}`, 0.25)) this.onWarp(k);
        });
        for (const f of T.flippers) collideFlipper(b, f);
        // ramp entrances: a ball crossing the mouth heading up the table goes up the ramp
        b.noRamp -= h;
        if (b.noRamp <= 0 && b.vy < -RAMP.minEntry)
          T.ramps.forEach((rp, k) => {
            const m = rp.mouth;
            if (py >= m.y && b.y < m.y && b.x > m.x0 && b.x < m.x1 && !b.ramp) {
              b.ramp = { k, s: 0.5, v: Math.hypot(b.vx, b.vy) * 0.92 };
              this.sfx.rampIn();
            }
          });
        if (b.ramp) continue;
        // spinner: a line across the left orbit lane
        const sp = T.spinner;
        if (b.x > sp.ax && b.x < sp.bx && (py - sp.ay) * (b.y - sp.ay) <= 0 && py !== b.y) {
          this.spinner.speed = Math.sign(b.vy || 1) * -Math.min(60, Math.abs(b.vy) * 0.03);
          this.fx.glow(41, 390, '#ffdd33', 26, 0.3);
        }
        // black hole
        b.noCapture -= h;
        const hx = b.x - T.hole.x;
        const hy = b.y - T.hole.y;
        if (b.noCapture <= 0 && hx * hx + hy * hy < T.hole.r * T.hole.r) {
          if (Math.hypot(b.vx, b.vy) < 1500) this.capture(b);
          else {
            // too fast: rims out
            b.vx *= 0.7;
            b.vy *= 0.7;
            b.noCapture = 0.2;
          }
        }
        // switches
        T.sensors.forEach((sn, k) => {
          const dx = b.x - sn.x;
          const dy = b.y - sn.y;
          const over = dx * dx + dy * dy < (sn.r + 4) ** 2;
          if (over && !b.inside.has(k)) {
            b.inside.add(k);
            this.onSensor(sn, b);
          } else if (!over) b.inside.delete(k);
        });
      }
      const bs = this.balls;
      for (let a = 0; a < bs.length; a++)
        for (let c = a + 1; c < bs.length; c++) {
          const A = bs[a]!;
          const B = bs[c]!;
          if (!A.captured && !B.captured && !A.ramp && !B.ramp) collideBalls(A, B);
        }
      for (const b of bs) if (!b.ramp) clampSpeed(b);
    }

    for (const b of this.balls) {
      if (b.captured) {
        this.updateCaptured(b);
        continue;
      }
      b.trail.unshift({ x: b.x, y: b.y, z: b.z });
      if (b.trail.length > 12) b.trail.pop();
      if (b.ramp) {
        b.still = 0;
        continue;
      }
      // Ball search: nudge a ball that's come to rest somewhere it shouldn't. (Not in the shooter
      // lane, and not on the flippers, where holding the ball is a legitimate move.)
      if (Math.hypot(b.vx, b.vy) < 8 && !(b.x > 446 && b.y > 880) && b.y < 780) {
        if ((b.still += STEP) > 4) {
          b.vy = -500;
          b.vx = rand(-200, 200);
          b.still = 0;
        }
      } else b.still = 0;
    }
    this.drain();
  }

  /** A ball on a ramp follows its track until it comes off the end or rolls back out. */
  private rideRamp(b: BallState, h: number) {
    const on = b.ramp!;
    const rp = this.table.ramps[on.k]!;
    const res = stepRamp(on, rp.path, h);
    const a = rampAt(rp.path, on.s);
    b.x = a.x;
    b.y = a.y;
    b.z = a.z;
    // keep a planar velocity for the trail colour and anything reading it
    const planar = Math.hypot(a.tx, a.ty) || 1;
    b.vx = (a.tx / planar) * on.v;
    b.vy = (a.ty / planar) * on.v;
    if (res === 'on') return;
    b.ramp = null;
    b.z = 0;
    if (res === 'end') {
      // off the end of the return wire and onto the inlane, rolling gently down to the flipper
      const v = Math.min(480, Math.max(250, on.v * 0.35));
      b.vx = (a.tx / planar) * v;
      b.vy = (a.ty / planar) * v;
      this.onRamp(on.k, b);
    } else {
      // didn't make it: rolls back out of the mouth
      b.x = a.x;
      b.y = rp.mouth.y + 2;
      b.vx = 0;
      b.vy = Math.max(80, -on.v);
      b.noRamp = 0.4;
    }
  }

  private onRamp(k: number, b: BallState) {
    const rp = this.table.ramps[k]!;
    this.sfx.rampMade(k);
    this.fx.burst(b.x, b.y, rp.color, 1.2);
    const top = rampAt(rp.path, rp.path.length * 0.45);
    this.fx.burst(top.x, top.y, rp.color, 1.4);
    this.award(this.rules.hit('ramp', k), b.x + (k ? -40 : 40), b.y - 30);
  }

  private drain() {
    const before = this.balls.length;
    const lost = this.balls.filter((b) => b.y > H + 30);
    if (!lost.length) return;
    this.balls = this.balls.filter((b) => b.y <= H + 30);
    if (this.state === 'attract') {
      if (!this.balls.length) this.serveBall();
      return;
    }
    if (this.state !== 'play') return;
    for (let k = 0; k < lost.length; k++) {
      if (this.ballSave > 0 && !this.rules.tilted) {
        this.autoLaunch++;
        if (!this.rules.multiball) {
          this.say({ title: 'BALL SAVED', color: '#5ff3f0', dur: 1.8, style: 'flash' });
          this.sound.saved();
          this.fx.glow(233, 930, '#5ff3f0', 120, 0.6);
          this.fx.ring(233, 930, 120, '#5ff3f0', 0.6, 4);
        }
      }
    }
    const remaining = this.balls.length + this.autoLaunch;
    if (remaining <= 1 && before > 1) {
      if (this.rules.wizard > 0) this.award(this.rules.wizardOver(), 233, 480);
      else if (this.rules.multiball) {
        this.rules.endMultiball();
        this.say({ title: 'MULTIBALL', sub: 'COMPLETE', color: '#9d8cff', dur: 1.8 });
      }
    }
    if (remaining === 0) this.endOfBall();
  }

  private endOfBall() {
    this.flippers(false, false);
    this.state = 'tally';
    this.tally = { ...this.rules.endBall(), t: 0 };
    this.sound.drain();
    this.fx.flashScreen(0.25, '#ff2050');
    this.dmd.clear();
  }

  private updateTally(dt: number) {
    const tl = this.tally!;
    tl.t += dt;
    if (tl.t > 0.6 && tl.t < 2.2) this.sound.tick();
    if (tl.t < 3.6) return;
    this.tally = null;
    const next = this.rules.nextBall();
    if (next === 'over') {
      this.state = 'gameover';
      this.overT = 0;
      this.lastScore = this.rules.score;
      if (this.rules.score > this.hi) {
        this.hi = this.rules.score;
        try {
          localStorage.setItem(HI_KEY, String(this.hi));
        } catch {
          /* private mode */
        }
        this.dmd.show({ title: 'NEW HIGH SCORE', sub: fmt(this.hi), color: '#ffdd33', dur: 4, style: 'flash', sparkle: true });
        this.sound.jackpot();
        for (let k = 0; k < 6; k++) this.fx.firework(rand(80, 400), rand(200, 600), k * 0.3);
      } else this.sound.gameOver();
      return;
    }
    this.state = 'play';
    this.serveBall();
    this.dropDown.fill(false);
    if (next === 'again') {
      this.say({ title: 'SHOOT AGAIN', color: '#5ff3f0', dur: 2.2, style: 'flash' });
      this.sound.extraBall();
    } else this.say({ title: `BALL ${this.rules.ball}`, dur: 2 });
  }

  // ================================================================== switches

  private onBumper(k: number) {
    const bp = this.table.bumpers[k]!;
    this.bumperFlash[k] = 1;
    this.sfx.bumper(k);
    this.fx.ring(bp.x, bp.y, bp.r + 26, bp.glow, 0.3, 3);
    this.fx.sparks(bp.x, bp.y, bp.glow, 8, 260, 0.35);
    this.fx.shake(0.06);
    this.award(this.rules.hit('bumper', k), bp.x, bp.y - bp.r - 10);
  }

  private onSling(k: number, b: BallState) {
    this.slingFlash[k] = 1;
    this.sfx.sling();
    this.fx.sparks(b.x, b.y, '#ff4fd8', 8, 220, 0.3);
    this.award(this.rules.hit('sling', k), b.x, b.y);
  }

  private onDrop(k: number) {
    this.dropDown[k] = true;
    const d = this.table.drops[k]!;
    const [sx, sy] = this.table.constellation[k]!;
    this.sfx.drop();
    this.fx.sparks(d.ax + 4, (d.ay + d.by) / 2, '#ff4fd8', 10, 200, 0.4);
    this.fx.glow(sx, sy, '#ffffff', 22, 0.6);
    this.award(this.rules.hit('drop', k), d.ax + 30, d.ay);
  }

  private onWarp(k: number) {
    const d = this.table.warps[k]!;
    this.sfx.target();
    this.fx.sparks(d.ax - 4, (d.ay + d.by) / 2, '#5ff3f0', 10, 200, 0.4);
    this.award(this.rules.hit('warp', k), d.ax - 30, d.ay);
  }

  private onSensor(s: Sensor, b: BallState) {
    switch (s.kind) {
      case 'lane':
        this.sfx.rollover(s.index);
        this.fx.glow(s.x, s.y + 36, '#ffdd33', 26, 0.5);
        this.award(this.rules.hit('lane', s.index), s.x, s.y + 20);
        break;
      case 'inlane':
        this.sfx.rollover(1);
        this.award(this.rules.hit('inlane', s.index), s.x, s.y);
        break;
      case 'outlane': {
        this.sfx.rollover(0);
        this.fx.glow(s.x, s.y, '#ff4f4f', 30, 0.5);
        const awards = this.rules.hit('outlane', s.index);
        if (awards.some((a) => a.event === 'kick')) {
          // the kickback fires the ball back up the left side
          b.vx = 40;
          b.vy = -1450;
          this.sfx.kickback();
          this.fx.burst(s.x, s.y + 10, '#ff4f4f', 1.4);
          this.fx.shake(0.25);
        }
        this.award(awards, s.x + 30, s.y);
        break;
      }
      case 'orbit':
        if (b.vy >= 0) return; // only shots going up the lane count
        this.sfx.rollover(3);
        this.fx.glow(s.x, s.y, '#9d8cff', 40, 0.5);
        this.fx.sparks(s.x, s.y, '#9d8cff', 12, 260, 0.4);
        this.award(this.rules.hit('orbit', s.index), s.index ? 400 : 70, s.y + 40);
        break;
    }
  }

  private capture(b: BallState) {
    const hole = this.table.hole;
    b.capAngle = Math.atan2(b.y - hole.y, b.x - hole.x);
    b.capR = Math.hypot(b.x - hole.x, b.y - hole.y);
    b.vx = b.vy = 0;
    b.trail = [];
    this.holeGlow = 1;
    this.sfx.holeIn();
    this.fx.ring(hole.x, hole.y, 70, '#9d8cff', 0.5, 3);
    const awards = this.rules.hit('hole');
    const multi = awards.some((a) => a.event === 'multiball');
    const lock = awards.some((a) => a.event === 'lock');
    const start = awards.some((a) => a.event === 'missionStart');
    b.captured = multi ? 3 : lock || start ? 2 : this.rules.multiball || this.rules.wizard > 0 ? 1.1 : 1.4;
    this.holdMultiball = this.holdMultiball || multi;
    this.award(awards, hole.x, hole.y - 30);
  }

  private updateCaptured(b: BallState) {
    const hole = this.table.hole;
    b.captured = Math.max(0, b.captured - STEP);
    b.capR = Math.max(0, b.capR - STEP * 40);
    b.capAngle += STEP * 14;
    b.x = hole.x + Math.cos(b.capAngle) * b.capR;
    b.y = hole.y + Math.sin(b.capAngle) * b.capR;
    if (Math.random() < 0.3) this.fx.sparks(hole.x, hole.y, PALETTE[Math.floor(Math.random() * 4)]!, 1, 120, 0.4, 1.4, 0);
    if (b.captured > 0) return;
    // kick it back out toward one of the flippers
    const a = Math.PI / 2 + (Math.random() < 0.5 ? -0.55 : 0.55);
    b.x = hole.x;
    b.y = hole.y + 4;
    b.vx = Math.cos(a) * 420;
    b.vy = Math.sin(a) * 420;
    b.noCapture = 0.8;
    this.sfx.holeOut();
    this.fx.burst(hole.x, hole.y, '#9d8cff', 1.5);
    this.fx.shake(0.15);
    if (this.holdMultiball) {
      this.holdMultiball = false;
      this.autoLaunch += 2;
      this.ballSave = MULTIBALL_SAVE;
    }
  }

  // ================================================================== awards → show

  private award(awards: Award[], x: number, y: number) {
    const demo = this.state === 'attract';
    for (const a of awards) {
      if (a.points >= 5000 && !demo) this.fx.popup(x, y, fmt(a.points), this.rules.x2 > 0 ? '#5ff3f0' : '#ffffff');
      const T = this.table;
      switch (a.event) {
        case 'skill':
          this.sfx.skill();
          this.lightShow = 1.5;
          this.fx.firework(x, y + 30);
          this.say({ title: a.title!, sub: a.sub, color: '#ffdd33', style: 'zoom', sparkle: true, dur: 2.4 });
          break;
        case 'lanes':
          this.sfx.lanesComplete();
          this.laneFlash = 1.5;
          this.lightShow = 1.2;
          for (const s of T.sensors.filter((s) => s.kind === 'lane')) this.fx.burst(s.x, s.y + 36, '#ffdd33', 1);
          this.say({ title: a.title!, sub: a.sub, color: '#ffdd33', style: 'zoom', dur: 2.2 });
          break;
        case 'constellation':
          this.sfx.bigEvent();
          this.constellationT = 2.5;
          this.lightShow = 1.5;
          T.constellation.forEach(([sx, sy], k) => this.fx.later(k * 0.12, () => this.fx.burst(sx, sy, '#ff4fd8', 1.2)));
          this.fx.later(1.6, () => {
            this.dropDown.fill(false);
            this.sfx.drop();
          });
          this.say({ title: a.title!, sub: a.sub, color: '#ff4fd8', style: 'scroll', dur: 2.6 });
          break;
        case 'warp':
          this.sfx.bigEvent();
          this.warpFlash = 2;
          this.lightShow = 1.5;
          this.fx.flashScreen(0.3, '#5ff3f0');
          this.say({ title: a.title!, sub: a.sub, color: '#5ff3f0', style: 'zoom', dur: 2.4 });
          break;
        case 'storm':
          this.sfx.bigEvent();
          this.lightShow = 1;
          for (const bp of T.bumpers) this.fx.burst(bp.x, bp.y, bp.glow, 1.4);
          this.say({ title: a.title!, sub: a.sub, color: '#ff9a3d', style: 'flash', dur: 2.2 });
          break;
        case 'combo':
          this.sfx.combo(this.rules.combo);
          this.say({ title: a.title!, sub: a.sub, color: '#9d8cff', style: 'zoom', dur: 1.4, urgent: true });
          break;
        case 'jackpot':
          this.sfx.jackpot();
          this.lightShow = 3;
          this.fx.flashScreen(0.5, '#ffdd33');
          this.fx.shake(0.5);
          for (let k = 0; k < 7; k++) this.fx.firework(rand(70, 400), rand(160, 620), k * 0.18);
          this.say({ title: a.title!, sub: a.sub, color: '#ffdd33', style: 'flash', sparkle: true, dur: 3, urgent: true });
          break;
        case 'multiball':
          this.sfx.multiball();
          this.lightShow = 4;
          this.fx.flashScreen(0.9, '#ffffff');
          this.fx.shake(0.8);
          this.fx.ring(T.hole.x, T.hole.y, 400, '#ffffff', 1, 6);
          this.fx.ring(T.hole.x, T.hole.y, 260, '#ff4fd8', 1.2, 8);
          for (let k = 0; k < 10; k++) this.fx.firework(rand(60, 410), rand(140, 700), 0.2 + k * 0.2);
          this.say({ title: a.title!, sub: a.sub, color: '#ff4fd8', style: 'zoom', sparkle: true, dur: 3.2, urgent: true });
          break;
        case 'ramp':
          break;
        case 'lockLit':
          this.sfx.bigEvent();
          this.lightShow = 1;
          this.say({ title: a.title!, sub: a.sub, color: '#ff4fd8', style: 'flash', dur: 2 });
          break;
        case 'lock':
          this.sfx.lock();
          this.lightShow = 1.5;
          this.fx.ring(T.hole.x, T.hole.y, 140, '#ff4fd8', 0.8, 5);
          this.fx.flashScreen(0.3, '#ff4fd8');
          this.say({ title: a.title!, sub: a.sub, color: '#ff4fd8', style: 'zoom', dur: 2.4, urgent: true });
          break;
        case 'missionLit':
          this.sfx.bigEvent();
          this.say({ title: a.title!, sub: a.sub, color: '#7cff6b', style: 'flash', dur: 2.2 });
          break;
        case 'missionStart': {
          const c = PLANET_COLORS[this.rules.mission?.index ?? 0]!;
          this.sfx.missionStart();
          this.lightShow = 1.5;
          this.fx.ring(T.hole.x, T.hole.y, 300, c, 1, 6);
          this.say({ title: a.title!, sub: a.sub, color: c, style: 'scroll', dur: 3, urgent: true });
          break;
        }
        case 'missionProgress':
          this.sfx.combo(1);
          this.say({ title: a.title!, sub: a.sub, color: '#7cff6b', style: 'zoom', dur: 1.2, urgent: true });
          break;
        case 'missionDone':
          this.sfx.jackpot();
          this.lightShow = 2.5;
          this.fx.flashScreen(0.45, '#7cff6b');
          for (let k = 0; k < 5; k++) this.fx.firework(rand(80, 390), rand(180, 620), k * 0.2);
          this.say({ title: a.title!, sub: a.sub, color: '#7cff6b', style: 'flash', sparkle: true, dur: 3, urgent: true });
          break;
        case 'missionFail':
          this.sfx.drain();
          this.say({ title: a.title!, sub: a.sub, color: '#ff4f4f', style: 'flash', dur: 2.4, urgent: true });
          break;
        case 'wizard':
          this.sfx.multiball();
          this.lightShow = 5;
          this.fx.flashScreen(1, '#ffffff');
          this.fx.shake(1);
          for (let k = 0; k < 16; k++) this.fx.firework(rand(60, 410), rand(140, 720), k * 0.15);
          this.say({ title: a.title!, sub: a.sub, color: '#ffffff', style: 'zoom', sparkle: true, dur: 3.5, urgent: true });
          this.autoLaunch += Math.max(0, 4 - this.balls.length - this.autoLaunch);
          this.ballSave = 20;
          break;
        case 'wizardEnd':
          this.sfx.bigEvent();
          this.say({ title: a.title!, sub: a.sub, color: '#ffffff', style: 'flash', dur: 2.4 });
          break;
        case 'kickbackLit':
          if (a.title) this.say({ title: a.title, sub: a.sub, color: '#ff4f4f', dur: 1.6 });
          break;
        case 'kick':
          this.say({ title: 'KICKBACK', color: '#ff4f4f', style: 'flash', dur: 1.2, urgent: true });
          break;
        case 'extraBall':
        case 'extraBallLit':
          this.sfx.extraBall();
          this.lightShow = 1.5;
          this.say({ title: a.title!, sub: a.sub, color: '#7cff6b', style: 'flash', sparkle: a.event === 'extraBall', dur: 2.4 });
          break;
        default:
          if (a.title) this.say({ title: a.title, sub: a.sub, color: '#9d8cff', dur: 1.8 });
      }
    }
  }

  // ================================================================== drawing

  /** What the display shows when no message is up. */
  dmdIdle(): { big: string; small: string; color?: string } {
    const r = this.rules;
    if (this.state === 'attract') {
      const page = Math.floor(this.attractT / 3) % 4;
      if (page === 0) return { big: 'STAR BALL', small: 'A SPACE PINBALL ADVENTURE' };
      if (page === 1) return { big: this.touch ? 'TAP TO START' : 'PRESS ENTER', small: this.touch ? 'TOUCH LEFT / RIGHT FOR FLIPPERS' : 'ARROWS OR Z / FOR FLIPPERS', color: '#5ff3f0' };
      if (page === 2) return { big: fmt(this.hi), small: 'HIGH SCORE', color: '#ffdd33' };
      return { big: fmt(this.lastScore), small: 'LAST SCORE' };
    }
    if (this.state === 'tally' && this.tally) {
      const tl = this.tally;
      const k = Math.min(1, Math.max(0, (tl.t - 0.6) / 1.6));
      return { big: fmt(Math.round(tl.total * k)), small: `BONUS ${fmt(tl.bonus)} × ${tl.mult}`, color: '#ff8a1e' };
    }
    if (this.state === 'gameover') return { big: fmt(r.score), small: this.overT > 2.5 ? (this.touch ? 'GAME OVER · TAP TO PLAY' : 'GAME OVER · PRESS ENTER') : 'GAME OVER' };
    const bits = [`BALL ${r.ball}`];
    if (r.wizard > 0) bits.push(`CORE ${Math.ceil(r.wizard)}s`);
    else if (r.mission) bits.push(`${MISSIONS[r.mission.index]!.name} ${Math.ceil(r.mission.time)}s`);
    else if (r.lockLit) bits.push('LOCK LIT');
    else if (r.missionReady) bits.push(`${MISSIONS[r.missionSel]!.name} READY`);
    if (r.mult > 1) bits.push(`${r.mult}X BONUS`);
    if (r.x2 > 0) bits.push(`2X ${Math.ceil(r.x2)}s`);
    if (r.multiball) bits.push('MULTIBALL');
    if (r.tilted) bits.push('TILT');
    return { big: fmt(r.score), small: bits.join('  ·  ') };
  }

  /** Draws the 2D layer (the 3D scene renders itself in start.ts). */
  draw(ctx: CanvasRenderingContext2D, rs: number) {
    const sc = this.scene;
    this.overlay.draw(ctx, this, rs, sc ? (x, y, h) => sc.project(x, y, h) : (x, y) => [x, y, 1]);
  }
}
