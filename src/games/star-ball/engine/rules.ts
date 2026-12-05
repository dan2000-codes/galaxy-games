/**
 * Star Ball's rules and scoring (pure, tested). The game reports each switch the ball hits; the
 * rules answer with points and any big events (messages, light shows, multiball…).
 *
 * Several goals run side by side, so there's always a choice of what to shoot for:
 *
 *  - S·T·A·R top lanes: light all four to raise the bonus multiplier (up to 6×) and light a
 *    MISSION at the black hole. The flippers rotate the lit lanes. A plunge into the blinking lane
 *    is a SKILL SHOT.
 *  - Missions: the slingshots change which planet is offered; the black hole starts it. Each is a
 *    30-second task: MARS (3 ramps), JUPITER (20 bumpers), SATURN (3 orbits), NEPTUNE (6 targets).
 *    Visit all four planets for GALACTIC CORE: 4-ball wizard mode, every switch ×5.
 *  - Black hole priority: a lit lock, then a lit jackpot, then a ready mission.
 *  - Ramps (COMET left, NOVA right): two ramps light LOCK at the black hole. Lock two balls, then
 *    the third lit lock starts SUPERNOVA MULTIBALL, where the black hole is a growing JACKPOT.
 *  - Constellation drop targets: lights the JACKPOT (every second one lights EXTRA BALL).
 *  - WARP targets: 2× scoring for 30 seconds. Bumpers: PLANET STORM every 30 hits.
 *  - Ramps and orbits back to back build COMBOS. Inlanes relight the left-outlane KICKBACK.
 */
import { BALLS_PER_GAME } from './constants';

export type SwitchKind = 'bumper' | 'sling' | 'lane' | 'drop' | 'warp' | 'spinner' | 'orbit' | 'ramp' | 'hole' | 'inlane' | 'outlane';

export type GameEvent =
  | 'skill'
  | 'lanes'
  | 'constellation'
  | 'warp'
  | 'storm'
  | 'combo'
  | 'ramp'
  | 'lockLit'
  | 'lock'
  | 'jackpot'
  | 'multiball'
  | 'missionLit'
  | 'missionStart'
  | 'missionProgress'
  | 'missionDone'
  | 'missionFail'
  | 'wizard'
  | 'wizardEnd'
  | 'extraBall'
  | 'extraBallLit'
  | 'kickbackLit'
  | 'kick'
  | 'hole';

export interface Award {
  points: number;
  event?: GameEvent;
  /** A message for the display. */
  title?: string;
  sub?: string;
}

export interface Mission {
  name: string;
  goal: string;
  target: number;
  counts: SwitchKind[];
}

export const MISSIONS: Mission[] = [
  { name: 'MARS', goal: 'RAMPS', target: 3, counts: ['ramp'] },
  { name: 'JUPITER', goal: 'BUMPERS', target: 20, counts: ['bumper'] },
  { name: 'SATURN', goal: 'ORBITS', target: 3, counts: ['orbit'] },
  { name: 'NEPTUNE', goal: 'TARGETS', target: 6, counts: ['drop', 'warp'] },
];

export const STORM_EVERY = 30;
export const MAX_MULT = 6;
export const MISSION_TIME = 30;
export const WIZARD_TIME = 45;
export const RAMPS_TO_LOCK = 2;

const fmt = (n: number) => n.toLocaleString('en-US');

export class Rules {
  score = 0;
  ball = 1;
  extraBalls = 0;
  bonus = 0;
  mult = 1;
  lanes = [false, false, false, false];
  drops = [false, false, false, false, false];
  warps = [false, false, false];
  jackpotLit = false;
  extraBallLit = false;
  multiball = false;
  jackpots = 0;
  constellations = 0;
  bumperHits = 0;
  /** Ramps made toward lighting the lock; balls locked (0–2). */
  rampsToLock = 0;
  lockLit = false;
  locks = 0;
  /** A mission can be started at the black hole; which planet is offered; the one running. */
  missionReady = true;
  missionSel = 0;
  mission: { index: number; progress: number; time: number } | null = null;
  visited = [false, false, false, false];
  /** Seconds left of Galactic Core (wizard mode). */
  wizard = 0;
  kickback = true;
  inlanes = 0;
  /** Seconds left of 2× scoring / planet storm / the combo window. */
  x2 = 0;
  storm = 0;
  comboT = 0;
  combo = 0;
  skillLane = 0;
  skillLive = false;
  tilted = false;

  newGame() {
    Object.assign(this, new Rules());
    this.newBall();
  }

  /** Per-ball resets (lights, locks, missions visited and targets carry over between balls). */
  newBall() {
    this.bonus = 0;
    this.mult = 1;
    this.tilted = false;
    this.multiball = false;
    this.mission = null;
    this.wizard = 0;
    this.x2 = 0;
    this.storm = 0;
    this.combo = 0;
    this.comboT = 0;
    this.skillLane = Math.floor(Math.random() * 4);
    this.skillLive = false;
    this.selectNextMission(0);
  }

  /** Timers. Returns anything that ran out (a mission, wizard mode). */
  tick(dt: number): Award[] {
    this.x2 = Math.max(0, this.x2 - dt);
    this.storm = Math.max(0, this.storm - dt);
    this.comboT = Math.max(0, this.comboT - dt);
    const out: Award[] = [];
    if (this.mission && (this.mission.time -= dt) <= 0) {
      const m = MISSIONS[this.mission.index]!;
      this.mission = null;
      out.push({ points: 0, event: 'missionFail', title: `${m.name} FAILED`, sub: 'TRY AGAIN: SHOOT THE BLACK HOLE' });
      this.missionReady = true;
    }
    if (this.wizard > 0 && (this.wizard -= dt) <= 0) out.push(...this.endWizard());
    return out;
  }

  /** The flippers shift the lit top lanes left or right. */
  rotateLanes(dir: -1 | 1) {
    const l = this.lanes;
    if (dir > 0) l.unshift(l.pop()!);
    else l.push(l.shift()!);
  }

  private selectNextMission(step: number) {
    for (let k = 0; k < 4; k++) {
      const i = (this.missionSel + step + k) % 4;
      if (!this.visited[i]) {
        this.missionSel = i;
        return;
      }
    }
  }

  private pts(n: number, bonus = 0): number {
    const p = n * (this.x2 > 0 ? 2 : 1) * (this.wizard > 0 ? 5 : 1);
    this.score += p;
    this.bonus += bonus;
    return p;
  }

  private combos(base: number, out: Award[]) {
    this.combo = this.comboT > 0 ? this.combo + 1 : 1;
    this.comboT = 4;
    out.push({ points: this.pts(base * this.combo, 1000) });
    if (this.combo >= 2) out.push({ points: 0, event: 'combo', title: `COMBO ×${this.combo}`, sub: fmt(base * this.combo) });
  }

  private missionCount(kind: SwitchKind, out: Award[]) {
    const m = this.mission;
    if (!m) return;
    const def = MISSIONS[m.index]!;
    if (!def.counts.includes(kind)) return;
    m.progress++;
    if (m.progress < def.target) {
      out.push({ points: this.pts(5000), event: 'missionProgress', title: def.name, sub: `${def.goal} ${m.progress} / ${def.target}` });
      return;
    }
    this.mission = null;
    this.visited[m.index] = true;
    const done = this.visited.filter(Boolean).length;
    const v = 150_000 * done;
    out.push({ points: this.pts(v), event: 'missionDone', title: `${def.name} VISITED`, sub: fmt(v) });
    if (this.visited.every(Boolean)) {
      this.wizard = WIZARD_TIME;
      this.missionReady = false;
      out.push({ points: this.pts(250_000), event: 'wizard', title: 'GALACTIC CORE', sub: 'EVERY SHOT ×5' });
    } else this.selectNextMission(1);
  }

  private endWizard(): Award[] {
    this.wizard = 0;
    this.visited = [false, false, false, false];
    this.missionReady = true;
    this.selectNextMission(0);
    return [{ points: 0, event: 'wizardEnd', title: 'GALACTIC CORE', sub: 'COMPLETE' }];
  }

  /** Wizard mode can also end early, when it's down to one ball. */
  wizardOver(): Award[] {
    return this.wizard > 0 ? this.endWizard() : [];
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
        // the slingshots change which planet the next mission visits
        if (this.missionReady && !this.mission) this.selectNextMission(1);
        break;
      case 'spinner':
        out.push({ points: this.pts(100, 20) });
        break;
      case 'inlane':
        this.inlanes++;
        out.push({ points: this.pts(1000, 100) });
        if (!this.kickback && this.inlanes % 3 === 0) {
          this.kickback = true;
          out.push({ points: 0, event: 'kickbackLit', title: 'KICKBACK', sub: 'IS LIT' });
        }
        break;
      case 'outlane':
        if (index === 0 && this.kickback) {
          this.kickback = false;
          out.push({ points: this.pts(5000), event: 'kick', title: 'KICKBACK' });
        } else out.push({ points: this.pts(5000) });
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
          if (!this.missionReady && !this.mission && !this.wizard) {
            this.missionReady = true;
            out.push({ points: 0, event: 'missionLit', title: 'MISSION READY', sub: 'SHOOT THE BLACK HOLE' });
          }
        }
        break;
      }
      case 'drop': {
        if (this.drops[index]) break;
        this.drops[index] = true;
        out.push({ points: this.pts(2500, 500) });
        this.missionCount('drop', out);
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
        this.missionCount('warp', out);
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
          if (!this.kickback) {
            this.kickback = true;
            out.push({ points: 0, event: 'kickbackLit' });
          }
        }
        break;
      }
      case 'orbit':
        this.combos(this.multiball ? 50_000 : 5000, out);
        this.missionCount('orbit', out);
        break;
      case 'ramp': {
        if (this.wizard > 0) {
          out.push({ points: this.pts(100_000), event: 'jackpot', title: 'CORE JACKPOT', sub: fmt(500_000) });
          break;
        }
        out.push({ points: 0, event: 'ramp' });
        this.combos(this.multiball ? 75_000 : 25_000, out);
        this.missionCount('ramp', out);
        if (!this.lockLit && !this.multiball && ++this.rampsToLock >= RAMPS_TO_LOCK) {
          this.rampsToLock = 0;
          this.lockLit = true;
          out.push({ points: 0, event: 'lockLit', title: 'LOCK IS LIT', sub: 'SHOOT THE BLACK HOLE' });
        }
        break;
      }
      case 'hole':
        out.push(...this.hole());
        break;
    }
    if (kind === 'bumper') this.missionCount('bumper', out);
    return out;
  }

  private hole(): Award[] {
    const out: Award[] = [{ points: this.pts(10_000, 1000), event: 'hole' }];
    if (this.extraBallLit) {
      this.extraBallLit = false;
      this.extraBalls++;
      out.push({ points: 0, event: 'extraBall', title: 'EXTRA BALL', sub: 'SHOOT AGAIN' });
    }
    if (this.wizard > 0) {
      out.push({ points: this.pts(100_000), event: 'jackpot', title: 'CORE JACKPOT', sub: fmt(500_000) });
    } else if (this.multiball) {
      this.jackpots++;
      const v = 250_000 + 50_000 * (this.jackpots - 1);
      out.push({ points: this.pts(v), event: 'jackpot', title: 'JACKPOT', sub: fmt(v) });
    } else if (this.lockLit) {
      this.lockLit = false;
      if (this.locks < 2) {
        this.locks++;
        out.push({ points: this.pts(25_000), event: 'lock', title: `BALL ${this.locks} LOCKED`, sub: this.locks === 2 ? 'ONE MORE FOR MULTIBALL' : 'RAMPS RELIGHT THE LOCK' });
      } else {
        this.locks = 0;
        this.multiball = true;
        out.push({ points: this.pts(50_000), event: 'multiball', title: 'SUPERNOVA', sub: 'MULTIBALL' });
      }
    } else if (this.jackpotLit) {
      this.jackpotLit = false;
      const v = 100_000 * this.constellations;
      out.push({ points: this.pts(v), event: 'jackpot', title: 'JACKPOT', sub: fmt(v) });
    } else if (this.missionReady && !this.mission) {
      const m = MISSIONS[this.missionSel]!;
      this.missionReady = false;
      this.mission = { index: this.missionSel, progress: 0, time: MISSION_TIME };
      out.push({ points: this.pts(20_000), event: 'missionStart', title: `MISSION: ${m.name}`, sub: `${m.target} ${m.goal} IN ${MISSION_TIME}s` });
    } else out.push({ points: 0, title: 'BLACK HOLE', sub: 'RAMPS LIGHT THE LOCK' });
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
