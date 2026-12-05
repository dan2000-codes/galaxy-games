/**
 * Star Ball's rules and scoring (pure, tested). The game reports each switch the ball hits; the
 * rules answer with points and any big events (messages, light shows, multiball…).
 *
 *  - S-T-A-R top lanes: light all four to raise the end-of-ball bonus multiplier (up to 6×).
 *    The flippers rotate the lit lanes. A plunge into the blinking lane is a SKILL SHOT.
 *  - Constellation drop targets: drop all five to light the black-hole JACKPOT
 *    (every second constellation also lights EXTRA BALL).
 *  - WARP targets: hit all three for WARP DRIVE, 2× scoring for 30 seconds.
 *  - Bumpers: every 30th bumper hit starts a PLANET STORM (bumpers worth 5,000 for 20 s).
 *  - Orbits: shots back to back (within 4 s) build a COMBO.
 *  - Black hole: the third capture starts SUPERNOVA MULTIBALL (3 balls), where every black hole
 *    shot is a JACKPOT, worth more each time.
 */
import { BALLS_PER_GAME } from './constants';

export type SwitchKind = 'bumper' | 'sling' | 'lane' | 'drop' | 'warp' | 'spinner' | 'orbit' | 'hole' | 'inlane' | 'outlane';

export type GameEvent =
  | 'skill'
  | 'lanes'
  | 'constellation'
  | 'warp'
  | 'storm'
  | 'combo'
  | 'jackpot'
  | 'multiball'
  | 'extraBall'
  | 'extraBallLit'
  | 'hole';

export interface Award {
  points: number;
  event?: GameEvent;
  /** A message for the display. */
  title?: string;
  sub?: string;
}

export const STORM_EVERY = 30;
export const MAX_MULT = 6;

export class Rules {
  score = 0;
  ball = 1;
  extraBalls = 0;
  bonus = 0;
  mult = 1;
  lanes = [false, false, false, false];
  drops = [false, false, false, false, false];
  warps = [false, false, false];
  holeCount = 0;
  jackpotLit = false;
  extraBallLit = false;
  multiball = false;
  jackpots = 0;
  constellations = 0;
  bumperHits = 0;
  /** Seconds left of 2× scoring / planet storm / the combo window. */
  x2 = 0;
  storm = 0;
  comboT = 0;
  combo = 0;
  /** The blinking top lane, and whether the skill shot is still live (from the plunge). */
  skillLane = 0;
  skillLive = false;
  tilted = false;

  newGame() {
    Object.assign(this, new Rules());
    this.newBall();
  }

  /** Per-ball state resets (lane lights and targets carry over between balls). */
  newBall() {
    this.bonus = 0;
    this.mult = 1;
    this.tilted = false;
    this.multiball = false;
    this.x2 = 0;
    this.storm = 0;
    this.combo = 0;
    this.comboT = 0;
    this.skillLane = Math.floor(Math.random() * 4);
    this.skillLive = false;
  }

  tick(dt: number) {
    this.x2 = Math.max(0, this.x2 - dt);
    this.storm = Math.max(0, this.storm - dt);
    this.comboT = Math.max(0, this.comboT - dt);
  }

  /** The flippers shift the lit top lanes left or right. */
  rotateLanes(dir: -1 | 1) {
    const l = this.lanes;
    if (dir > 0) l.unshift(l.pop()!);
    else l.push(l.shift()!);
  }

  private pts(n: number, bonus = 0): number {
    const p = n * (this.x2 > 0 ? 2 : 1);
    this.score += p;
    this.bonus += bonus;
    return p;
  }

  hit(kind: SwitchKind, index = 0): Award[] {
    if (this.tilted) return [];
    // Anything but a top lane ends the chance of a skill shot.
    if (kind !== 'lane' && kind !== 'spinner' && kind !== 'orbit') this.skillLive = false;
    const out: Award[] = [];
    switch (kind) {
      case 'bumper': {
        this.bumperHits++;
        out.push({ points: this.pts(this.storm > 0 ? 5000 : 1000, 100) });
        if (this.bumperHits % STORM_EVERY === 0) {
          this.storm = 20;
          out.push({ points: this.pts(25_000), event: 'storm', title: 'PLANET STORM', sub: 'BUMPERS 5,000' });
        }
        break;
      }
      case 'sling':
        out.push({ points: this.pts(110, 50) });
        break;
      case 'spinner':
        out.push({ points: this.pts(100, 20) });
        break;
      case 'inlane':
        out.push({ points: this.pts(1000, 100) });
        break;
      case 'outlane':
        out.push({ points: this.pts(5000) });
        break;
      case 'lane': {
        if (this.skillLive && index === this.skillLane) {
          this.skillLive = false;
          out.push({ points: this.pts(50_000), event: 'skill', title: 'SKILL SHOT', sub: '50,000' });
        }
        this.skillLive = false;
        if (this.lanes[index]) {
          out.push({ points: this.pts(250) });
          break;
        }
        this.lanes[index] = true;
        out.push({ points: this.pts(1000, 500) });
        if (this.lanes.every(Boolean)) {
          this.lanes = [false, false, false, false];
          this.mult = Math.min(MAX_MULT, this.mult + 1);
          out.push({ points: this.pts(25_000), event: 'lanes', title: 'S·T·A·R', sub: `BONUS ${this.mult}X` });
        }
        break;
      }
      case 'drop': {
        if (this.drops[index]) break;
        this.drops[index] = true;
        out.push({ points: this.pts(2500, 500) });
        if (this.drops.every(Boolean)) {
          this.drops = this.drops.map(() => false);
          this.constellations++;
          this.jackpotLit = true;
          out.push({ points: this.pts(25_000 * this.constellations), event: 'constellation', title: 'CONSTELLATION', sub: 'JACKPOT IS LIT' });
          if (this.constellations % 2 === 0 && !this.extraBallLit) {
            this.extraBallLit = true;
            out.push({ points: 0, event: 'extraBallLit', title: 'EXTRA BALL', sub: 'IS LIT' });
          }
        }
        break;
      }
      case 'warp': {
        if (this.warps[index]) {
          out.push({ points: this.pts(500) });
          break;
        }
        this.warps[index] = true;
        out.push({ points: this.pts(5000, 300) });
        if (this.warps.every(Boolean)) {
          this.warps = [false, false, false];
          this.x2 = 30;
          out.push({ points: this.pts(20_000), event: 'warp', title: 'WARP DRIVE', sub: '2X SCORING' });
        }
        break;
      }
      case 'orbit': {
        this.combo = this.comboT > 0 ? this.combo + 1 : 1;
        this.comboT = 4;
        const base = this.multiball ? 50_000 : 5000;
        out.push({ points: this.pts(base * this.combo, 1000) });
        if (this.combo >= 2) out.push({ points: 0, event: 'combo', title: `COMBO ×${this.combo}`, sub: (base * this.combo).toLocaleString('en-US') });
        break;
      }
      case 'hole': {
        this.holeCount++;
        out.push({ points: this.pts(10_000, 1000), event: 'hole' });
        if (this.extraBallLit) {
          this.extraBallLit = false;
          this.extraBalls++;
          out.push({ points: 0, event: 'extraBall', title: 'EXTRA BALL', sub: 'SHOOT AGAIN' });
        }
        if (this.multiball) {
          this.jackpots++;
          const v = 250_000 + 50_000 * (this.jackpots - 1);
          out.push({ points: this.pts(v), event: 'jackpot', title: 'JACKPOT', sub: v.toLocaleString('en-US') });
        } else if (this.jackpotLit) {
          this.jackpotLit = false;
          const v = 100_000 * this.constellations;
          out.push({ points: this.pts(v), event: 'jackpot', title: 'JACKPOT', sub: v.toLocaleString('en-US') });
        } else if (this.holeCount % 3 === 0) {
          this.multiball = true;
          out.push({ points: this.pts(50_000), event: 'multiball', title: 'SUPERNOVA', sub: 'MULTIBALL' });
        } else {
          out.push({ points: 0, title: 'BLACK HOLE', sub: `${this.holeCount % 3} OF 3 FOR MULTIBALL` });
        }
        break;
      }
    }
    return out;
  }

  endMultiball() {
    this.multiball = false;
  }

  /** End of ball: the bonus × multiplier (nothing if tilted). Adds it to the score. */
  endBall() {
    const total = this.tilted ? 0 : this.bonus * this.mult;
    const res = { bonus: this.tilted ? 0 : this.bonus, mult: this.mult, total };
    this.score += total;
    return res;
  }

  /** After the bonus: the next ball, the same one again (extra ball), or game over. */
  nextBall(): 'again' | 'next' | 'over' {
    if (this.extraBalls > 0) {
      this.extraBalls--;
      this.newBall();
      return 'again';
    }
    if (this.ball >= BALLS_PER_GAME) return 'over';
    this.ball++;
    this.newBall();
    return 'next';
  }
}
