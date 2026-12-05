/**
 * Space Shooter: the game itself (state, rules, drawing). start.ts runs it on a canvas.
 *
 *   title ──start──▶ play: stage ─▶ warning ─▶ boss ─▶ bossDying ─▶ clear ─▶ warp ─▶ next stage
 *                      │ out of ships
 *                      ▼
 *                   gameover ──▶ title
 */
import { EXTEND_EVERY, H, INTRO_ROWS, PLAYER, SCROLL_SPEED, STAGES, TILE, W, type StageTheme } from './constants';
import { Fx } from './fx';
import type { Input } from './input';
import { generateLevel, type GroundKind, type Level, type Wave } from './level';
import { rng } from './rng';
import { Backdrop, Base, screenY } from './scenery';
import type { Sound } from './audio';
import { buildSprites, drawGlow, drawSprite, rgba, tinted, type SpriteSet } from './sprites';
import {
  MAX_LEVEL,
  MAX_OPTIONS,
  WEAPONS,
  WEAPON_INFO,
  applyPickup,
  armsAfterDeath,
  homingVolley,
  laserStats,
  medalValue,
  newArms,
  spreadPattern,
  type Arms,
  type PickupKind,
} from './weapons';

export type State = 'title' | 'play' | 'gameover';
type Phase = 'stage' | 'warning' | 'boss' | 'bossDying' | 'clear' | 'warp';
type AirKind = 'dart' | 'swooper' | 'gunship' | 'mine' | 'carrier' | 'emissile' | 'interceptor' | 'bomber' | 'saucer' | 'lancer';
type EnemyKind = AirKind | GroundKind;

interface Enemy {
  kind: EnemyKind;
  ground: boolean;
  x: number;
  y: number;
  /** Stage position (ground targets only). */
  p: number;
  vx: number;
  vy: number;
  hp: number;
  r: number;
  /** Age in seconds; negative = waiting to enter (staggered formations). */
  t: number;
  flash: number;
  angle: number;
  fireT: number;
  score: number;
  dead: boolean;
  /** Per-kind parameters. */
  a: number;
  b: number;
  /** Animation: silo hatch, recoil, bunker slit glow, lancer charge. */
  open: number;
  /** Colour shift (degrees) shared by the whole wave, so each wave looks a little different. */
  hue: number;
}

const STATS: Record<EnemyKind, { hp: number; r: number; score: number; power: number }> = {
  dart: { hp: 1, r: 11, score: 100, power: 1 },
  swooper: { hp: 2, r: 13, score: 150, power: 1 },
  gunship: { hp: 16, r: 26, score: 1000, power: 3 },
  mine: { hp: 3, r: 12, score: 200, power: 2 },
  carrier: { hp: 8, r: 22, score: 500, power: 2 },
  emissile: { hp: 1, r: 7, score: 50, power: 1 },
  turret: { hp: 4, r: 14, score: 300, power: 2 },
  twin: { hp: 9, r: 16, score: 600, power: 2 },
  silo: { hp: 6, r: 14, score: 500, power: 2 },
  bunker: { hp: 26, r: 28, score: 1500, power: 3 },
  generator: { hp: 14, r: 26, score: 2000, power: 3 },
  interceptor: { hp: 2, r: 11, score: 200, power: 1 },
  bomber: { hp: 22, r: 28, score: 1500, power: 3 },
  saucer: { hp: 5, r: 15, score: 400, power: 2 },
  lancer: { hp: 3, r: 12, score: 300, power: 1 },
  flak: { hp: 6, r: 15, score: 400, power: 2 },
  spinner: { hp: 8, r: 15, score: 500, power: 2 },
  cannon: { hp: 20, r: 26, score: 1200, power: 3 },
  radar: { hp: 5, r: 14, score: 800, power: 2 },
};

interface BossPart {
  dx: number;
  dy: number;
  r: number;
  hp: number;
  max: number;
  alive: boolean;
  flash: number;
  angle: number;
  core: boolean;
  fireT: number;
}
type Pattern = 'fan' | 'ring' | 'spiral' | 'burst';
const BOSS_PATTERNS: Pattern[][] = [['fan', 'ring'], ['fan', 'spiral', 'ring'], ['spiral', 'burst', 'ring', 'fan']];

interface Boss {
  x: number;
  y: number;
  t: number;
  entered: boolean;
  parts: BossPart[];
  pattern: number;
  patternT: number;
  fireT: number;
  spin: number;
}

type Target = { e: Enemy } | { part: BossPart };

interface Shot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  dmg: number;
  color: string;
  kind: 'bolt' | 'missile' | 'pod';
  life: number;
  tgt: Target | null;
  retarget: number;
}
interface EShot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  color: string;
}
interface Item {
  x: number;
  y: number;
  vx: number;
  vy: number;
  kind: 'weapon' | 'bomb' | 'option' | 'medal';
  t: number;
  phase: number;
}

/** Hue shifts (degrees) for enemy waves: subtle, in both directions. */
const WAVE_HUES = [-40, -28, -16, 16, 28, 40];

const HI_KEY = 'space-shooter:hi';
const loadHi = () => {
  try {
    return Number(localStorage.getItem(HI_KEY)) || 50_000;
  } catch {
    return 50_000;
  }
};

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const rand = (a: number, b: number) => a + Math.random() * (b - a);
/** Angle difference wrapped to -π..π. */
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const dist2 = (ax: number, ay: number, bx: number, by: number) => (ax - bx) ** 2 + (ay - by) ** 2;
const FONT = "'Orbitron', sans-serif";

export class Game {
  state: State = 'title';
  /** Show touch prompts (set from the shell's touch detection). */
  touch = false;
  paused = false;

  private phase: Phase = 'stage';
  private phaseT = 0;
  private overT = 0;
  private t = 0;
  private stage = 0;
  private loop = 0;
  private theme: StageTheme = STAGES[0]!;
  private level!: Level;
  private base!: Base;
  private backdrop!: Backdrop;
  private sprites!: SpriteSet;
  private scroll = 0;
  private scrollV = 0;
  private warp = 0;

  private player = { x: W / 2, y: H - 120, alive: true, invuln: 0, respawnT: 0, enterT: 0, fireT: 0, missileT: 0, podT: 0, bank: 0, laser: false };
  private pods = [
    { x: W / 2, y: H },
    { x: W / 2, y: H },
  ];
  private arms: Arms = newArms();
  private lives = 0;
  score = 0;
  private hi = loadHi();
  private newHi = false;
  private nextExtend = EXTEND_EVERY;
  private medalChain = 0;
  private gameOverPending = false;
  private bombT = 0;

  private shots: Shot[] = [];
  private eshots: EShot[] = [];
  private enemies: Enemy[] = [];
  private items: Item[] = [];
  private boss: Boss | null = null;
  private groundIdx = 0;
  private waveIdx = 0;
  private lastHue = 0;
  private fx = new Fx();
  private banner: { title: string; sub: string; t: number; dur: number; color: string } | null = null;

  constructor(
    private readonly input: Input,
    private readonly sound: Sound,
  ) {
    this.loadStage(0, 0, true);
  }

  private get difficulty() {
    return this.stage + this.loop * 3;
  }

  // ================================================================== flow

  private loadStage(stage: number, loop: number, demo = false) {
    this.stage = stage;
    this.loop = loop;
    this.theme = STAGES[stage]!;
    const seed = demo ? 20251 : (Date.now() ^ (stage * 7919)) >>> 0;
    this.level = generateLevel(stage, this.difficulty, seed);
    this.base = new Base(this.level, this.theme);
    this.backdrop = new Backdrop(this.theme, seed);
    this.sprites = buildSprites(this.theme.accent, this.theme.boss);
    this.scroll = demo ? INTRO_ROWS * TILE - 120 : 0;
    this.scrollV = SCROLL_SPEED;
    this.groundIdx = 0;
    this.waveIdx = 0;
    this.enemies = [];
    this.eshots = [];
    this.items = [];
    this.shots = [];
    this.boss = null;
    this.setPhase('stage');
  }

  private setPhase(p: Phase) {
    this.phase = p;
    this.phaseT = 0;
  }

  private showBanner(title: string, sub: string, dur = 3, color = '#ffffff') {
    this.banner = { title, sub, t: 0, dur, color };
  }

  private startGame() {
    this.score = 0;
    this.newHi = false;
    this.lives = PLAYER.startLives;
    this.arms = newArms();
    this.medalChain = 0;
    this.nextExtend = EXTEND_EVERY;
    this.gameOverPending = false;
    this.bombT = 0;
    this.fx.clear();
    this.loadStage(0, 0);
    this.state = 'play';
    this.respawn();
    this.showBanner('STAGE 1', this.theme.name);
  }

  private nextStage() {
    let s = this.stage + 1;
    let l = this.loop;
    if (s >= STAGES.length) {
      s = 0;
      l++;
    }
    this.loadStage(s, l);
    this.showBanner(`STAGE ${s + 1}${l ? ` · LOOP ${l + 1}` : ''}`, this.theme.name);
  }

  private respawn() {
    const pl = this.player;
    pl.alive = true;
    pl.x = W / 2;
    pl.y = H + 40;
    pl.enterT = 0.8;
    pl.invuln = PLAYER.invuln;
    pl.bank = 0;
    this.pods.forEach((p) => {
      p.x = W / 2;
      p.y = H + 40;
    });
  }

  togglePause() {
    if (this.state !== 'play') return;
    this.paused = !this.paused;
    if (this.paused) this.stopLaser();
  }

  /** Tab hidden, window blurred…: pause a game in progress. */
  autoPause() {
    if (this.state === 'play' && !this.paused) this.togglePause();
  }

  /** The on-screen bomb button. */
  pressBomb() {
    this.input.press('KeyX');
  }

  private stopLaser() {
    if (this.player.laser) {
      this.player.laser = false;
      this.sound.laser(false);
    }
  }

  // ================================================================== update

  update(dt: number) {
    const i = this.input;
    if (this.paused) {
      if (i.consume('KeyP')) this.paused = false;
      i.endStep();
      return;
    }
    this.t += dt;
    if (this.banner && (this.banner.t += dt) > this.banner.dur) this.banner = null;

    if (this.state === 'title') {
      this.scroll += 40 * dt;
      if (this.scroll > this.level.endScroll - 400) this.loadStage(0, 0, true);
      this.player.x = W / 2 + Math.sin(this.t * 0.7) * 60;
      this.player.y = H * 0.74;
      this.spawnGround();
      this.updateEnemies(dt, 40 * dt);
      this.fx.update(dt, 40 * dt);
      this.backdrop.update(dt, 40, 0);
      if (i.consume('Enter', 'Space') || i.tapped) this.startGame();
    } else {
      if (this.state === 'play' && i.consume('KeyP')) this.togglePause();
      this.updatePlay(dt);
      if (this.state === 'gameover') {
        this.overT += dt;
        if (this.overT > 2 && (i.consume('Enter', 'Space') || i.tapped)) {
          this.state = 'title';
          this.fx.clear();
          this.loadStage(0, 0, true);
        }
      }
    }
    i.endStep();
  }

  private updatePlay(dt: number) {
    this.phaseT += dt;
    const L = this.level;
    // Scroll: eases to a stop at the boss arena.
    const target = this.phase === 'stage' || this.phase === 'warning' ? clamp((L.endScroll - this.scroll) * 0.6, 0, SCROLL_SPEED) : 0;
    this.scrollV += (target - this.scrollV) * Math.min(1, dt * 3);
    const dy = this.scrollV * dt;
    this.scroll += dy;

    switch (this.phase) {
      case 'stage':
        if (this.scroll >= L.bossAt) {
          this.setPhase('warning');
          this.showBanner('WARNING', 'HUGE ENEMY APPROACHING', 3, '#ff4f6a');
          this.sound.warning();
        }
        break;
      case 'warning':
        if (this.phaseT > 3.2) {
          this.spawnBoss();
          this.setPhase('boss');
        }
        break;
      case 'bossDying':
        if (this.phaseT > 2.6) this.finishBoss();
        break;
      case 'clear':
        if (this.phaseT > 3.6) {
          this.setPhase('warp');
          this.sound.warp();
        }
        break;
      case 'warp':
        if (this.phaseT > 2.4) this.nextStage();
        break;
    }
    this.warp = this.phase === 'warp' ? Math.min(1, this.phaseT / 0.8) * Math.min(1, (2.4 - this.phaseT) * 2) : 0;

    this.spawnGround();
    if (this.phase === 'stage')
      while (this.waveIdx < L.waves.length && L.waves[this.waveIdx]!.at <= this.scroll) this.spawnWave(L.waves[this.waveIdx++]!);

    this.updatePlayer(dt);
    this.updateEnemies(dt, dy);
    this.updateBoss(dt);
    this.updateShots(dt);
    this.updateEShots(dt);
    this.updateItems(dt, dy);
    if (this.bombT > 0) {
      this.bombT -= dt;
      this.cancelBullets();
    }
    this.fx.update(dt, dy);
    this.backdrop.update(dt, this.scrollV, this.warp);
  }

  // ================================================================== player

  private updatePlayer(dt: number) {
    const pl = this.player;
    const i = this.input;
    if (!pl.alive) {
      i.takeDrag();
      if (this.state === 'play' && pl.respawnT > 0) {
        pl.respawnT -= dt;
        if (pl.respawnT <= 0) {
          if (this.gameOverPending) {
            this.state = 'gameover';
            this.overT = 0;
            this.saveHi();
          } else this.respawn();
        }
      }
      return;
    }
    pl.invuln -= dt;
    const ox = pl.x;
    if (pl.enterT > 0) {
      pl.enterT -= dt;
      pl.y += (H - 130 - pl.y) * Math.min(1, dt * 5);
      i.takeDrag();
    } else if (this.phase === 'warp') {
      pl.x += (W / 2 - pl.x) * Math.min(1, dt * 3);
      pl.y += (H * 0.66 - pl.y) * Math.min(1, dt * 2);
      i.takeDrag();
    } else {
      let mx = (i.isDown('ArrowRight', 'KeyD') ? 1 : 0) - (i.isDown('ArrowLeft', 'KeyA') ? 1 : 0);
      let my = (i.isDown('ArrowDown', 'KeyS') ? 1 : 0) - (i.isDown('ArrowUp', 'KeyW') ? 1 : 0);
      if (mx && my) {
        mx *= Math.SQRT1_2;
        my *= Math.SQRT1_2;
      }
      const d = i.takeDrag();
      pl.x = clamp(pl.x + mx * PLAYER.speed * dt + d.x * PLAYER.dragGain, 18, W - 18);
      pl.y = clamp(pl.y + my * PLAYER.speed * dt + d.y * PLAYER.dragGain, PLAYER.minY, H - 30);
    }
    pl.bank += (clamp((pl.x - ox) / dt / 300, -1, 1) - pl.bank) * Math.min(1, dt * 10);

    if (i.consume('KeyX', 'KeyB')) this.bomb();
    const firing = this.state === 'play' && pl.enterT <= 0 && this.phase !== 'warp' && this.phase !== 'clear' && (i.isDown('Space', 'KeyZ') || i.dragging);
    this.firePlayer(dt, firing);
    if (pl.laser) this.updateLaser(dt);

    // engine trail
    for (const ex of [-6, 6]) this.fx.glow(pl.x + ex + rand(-1, 1), pl.y + 24, '#5ff3f0', 5 + this.warp * 6, 0.16, false, 0, 180 + this.warp * 400);
    // option pods trail beside the ship
    this.pods.forEach((p, k) => {
      const tx = pl.x + (k ? 36 : -36);
      const ty = pl.y + 14 + Math.sin(this.t * 4 + k * 3) * 4;
      p.x += (tx - p.x) * Math.min(1, dt * 10);
      p.y += (ty - p.y) * Math.min(1, dt * 10);
    });
  }

  private firePlayer(dt: number, firing: boolean) {
    const pl = this.player;
    const A = this.arms;
    pl.fireT -= dt;
    pl.missileT -= dt;
    pl.podT -= dt;
    const laserOn = firing && A.type === 'laser';
    if (laserOn !== pl.laser) {
      pl.laser = laserOn;
      this.sound.laser(laserOn);
    }
    if (!firing) return;
    const color = WEAPON_INFO[A.type].color;
    const bolt = (x: number, y: number, vx: number, vy: number, dmg: number, kind: Shot['kind'] = 'bolt') =>
      this.shots.push({ x, y, vx, vy, dmg, color, kind, life: 1.4, tgt: null, retarget: 0 });

    if (A.type === 'spread' && pl.fireT <= 0) {
      pl.fireT = 0.085;
      for (const s of spreadPattern(A.level)) bolt(pl.x + s.dx, pl.y - 18, Math.sin(s.a) * 880, -Math.cos(s.a) * 880, 1);
      this.fx.glow(pl.x, pl.y - 24, color, 16, 0.07);
      this.sound.shoot();
    }
    if (A.type === 'homing') {
      if (pl.fireT <= 0) {
        pl.fireT = 0.1;
        bolt(pl.x - 7, pl.y - 16, 0, -880, 1);
        bolt(pl.x + 7, pl.y - 16, 0, -880, 1);
        this.fx.glow(pl.x, pl.y - 22, color, 12, 0.06);
        this.sound.shoot();
      }
      if (pl.missileT <= 0) {
        pl.missileT = 0.5;
        const n = homingVolley(A.level);
        for (let k = 0; k < n; k++) {
          const side = k % 2 ? 1 : -1;
          const m = Math.floor(k / 2) + 1;
          this.shots.push({ x: pl.x + side * 10, y: pl.y, vx: side * (80 + m * 60), vy: -100 - m * 25, dmg: 2.5, color, kind: 'missile', life: 2.6, tgt: null, retarget: 0 });
        }
        this.sound.missile();
      }
    }
    if (A.options && pl.podT <= 0) {
      pl.podT = 0.15;
      for (let k = 0; k < A.options; k++) {
        const p = this.pods[k]!;
        bolt(p.x, p.y - 8, A.type === 'spread' ? (k ? 110 : -110) : 0, -820, A.type === 'laser' ? 1.4 : 0.9, 'pod');
        this.fx.glow(p.x, p.y - 10, color, 8, 0.06);
      }
    }
  }

  private updateLaser(dt: number) {
    const pl = this.player;
    const { width, dps } = laserStats(this.arms.level);
    const half = width / 2;
    const color = WEAPON_INFO.laser.color;
    for (const e of this.enemies) {
      if (e.dead || e.t < 0 || e.y > pl.y || e.y < -e.r || Math.abs(e.x - pl.x) > half + e.r) continue;
      this.damage(e, dps * dt);
      if (Math.random() < 0.35) this.fx.sparks(e.x + rand(-half, half) * 0.5, e.y + e.r * 0.6, color, 2, 180, 0.25, 1.4, e.ground, Math.PI / 2, 1.1);
    }
    const b = this.boss;
    if (b?.entered)
      for (const part of b.parts) {
        if (!part.alive) continue;
        const px = b.x + part.dx;
        const py = b.y + part.dy;
        if (py < pl.y && Math.abs(px - pl.x) < half + part.r) {
          this.damagePart(part, dps * dt);
          if (Math.random() < 0.4) this.fx.sparks(px + rand(-6, 6), py + part.r * 0.7, color, 2, 200, 0.25, 1.4, false, Math.PI / 2, 1);
        }
      }
  }

  private bomb() {
    const pl = this.player;
    if (!pl.alive || this.arms.bombs <= 0 || this.bombT > 0 || this.state !== 'play') return;
    this.arms = { ...this.arms, bombs: this.arms.bombs - 1 };
    this.bombT = 1.1;
    pl.invuln = Math.max(pl.invuln, 1.8);
    this.fx.flashScreen(0.9, '#ffffff');
    this.fx.ring(pl.x, pl.y, 760, '#ffffff', 0.9, 16);
    this.fx.ring(pl.x, pl.y, 560, this.theme.accent, 1.1, 10);
    this.fx.ring(pl.x, pl.y, 360, '#ffcc55', 0.8, 8);
    this.fx.shake(0.7);
    this.sound.bomb();
    for (let k = 0; k < 10; k++) this.fx.explode(rand(30, W - 30), rand(40, H * 0.75), 2, k % 2 ? this.theme.accent : '#ffb13d');
    for (const e of this.enemies) if (!e.dead && e.t >= 0 && e.y > -30 && e.y < H + 30) this.damage(e, 30);
    if (this.boss?.entered) for (const part of this.boss.parts) this.damagePart(part, 30);
  }

  private killPlayer() {
    const pl = this.player;
    if (!pl.alive) return;
    pl.alive = false;
    this.stopLaser();
    this.fx.explode(pl.x, pl.y, 3, '#5ff3f0');
    this.fx.explode(pl.x, pl.y, 2, '#ffffff');
    this.fx.flashScreen(0.45, '#ff4fd8');
    this.fx.shake(0.6);
    this.sound.death();
    this.arms = armsAfterDeath(this.arms);
    this.medalChain = 0;
    if (this.lives <= 0) this.gameOverPending = true;
    else this.lives--;
    pl.respawnT = PLAYER.respawn;
  }

  /** Turns every enemy bullet into a harmless spark (bombs, boss death). */
  private cancelBullets() {
    for (const b of this.eshots) this.fx.glow(b.x, b.y, b.color, 8, 0.3);
    this.eshots.length = 0;
  }

  private addScore(n: number, x?: number, y?: number, color = '#ffffff') {
    this.score += n;
    if (x !== undefined && y !== undefined) this.fx.popup(x, y, String(n), color);
    if (this.score >= this.nextExtend) {
      this.nextExtend += EXTEND_EVERY;
      this.lives++;
      this.sound.oneUp();
      this.fx.popup(this.player.x, this.player.y - 40, 'EXTRA SHIP', '#7cff6b', true);
    }
    if (this.score > this.hi) {
      this.hi = this.score;
      this.newHi = true;
    }
  }

  private saveHi() {
    try {
      localStorage.setItem(HI_KEY, String(this.hi));
    } catch {
      /* private mode */
    }
  }

  // ================================================================== enemies

  private addEnemy(kind: EnemyKind, x: number, y: number, o: Partial<Enemy> = {}): Enemy {
    const st = STATS[kind];
    const tough = st.hp >= 4 ? 1 + 0.18 * this.difficulty : 1;
    const e: Enemy = {
      kind,
      ground: false,
      x,
      y,
      p: 0,
      vx: 0,
      vy: 0,
      hp: st.hp * tough,
      r: st.r,
      t: 0,
      flash: 0,
      angle: Math.PI / 2,
      fireT: rand(0.8, 2.2),
      score: st.score,
      dead: false,
      a: 0,
      b: 0,
      open: 0,
      hue: 0,
      ...o,
    };
    this.enemies.push(e);
    return e;
  }

  private spawnGround() {
    const g = this.level.ground;
    while (this.groundIdx < g.length && g[this.groundIdx]!.p < this.scroll + H + 50) {
      const s = g[this.groundIdx++]!;
      this.addEnemy(s.kind, s.x, screenY(s.p, this.scroll), { ground: true, p: s.p, fireT: rand(1, 3) });
    }
  }

  private spawnWave(w: Wave) {
    const r = rng(w.seed);
    const d = this.difficulty;
    // A subtle colour shift for the whole wave, never the same as the wave before.
    const options = WAVE_HUES.filter((h) => h !== this.lastHue);
    const hue = options[Math.floor(r() * options.length)]!;
    this.lastHue = hue;
    const n0 = this.enemies.length;
    this.spawnWaveShips(w, r, d);
    for (let k = n0; k < this.enemies.length; k++) this.enemies[k]!.hue = hue;
  }

  private spawnWaveShips(w: Wave, r: () => number, d: number) {
    switch (w.kind) {
      case 'darts': {
        const n = 5 + Math.min(3, d);
        const cx = 90 + r() * (W - 180);
        for (let k = 0; k < n; k++) {
          const o = k - (n - 1) / 2;
          this.addEnemy('dart', cx + o * 30, -20 - Math.abs(o) * 26, { vy: 140 + 12 * d });
        }
        break;
      }
      case 'column': {
        const left = r() < 0.5;
        for (let k = 0; k < 6 + Math.min(2, d); k++) this.addEnemy('dart', left ? 100 : W - 100, -20, { vy: 160 + 10 * d, a: 2.6, b: left ? 140 : -140, t: -k * 0.3 });
        break;
      }
      case 'swoopers': {
        const left = r() < 0.5;
        const y0 = 50 + r() * 90;
        for (let k = 0; k < 4 + Math.min(2, d); k++) this.addEnemy('swooper', left ? -20 : W + 20, y0, { vx: left ? 230 : -230, vy: 40, t: -k * 0.32 });
        break;
      }
      case 'gunship': {
        const n = d >= 2 ? 2 : 1;
        for (let k = 0; k < n; k++) this.addEnemy('gunship', n === 1 ? W / 2 : W * (0.3 + 0.4 * k), -40, { a: 120 + k * 30, b: r() * 6.28 });
        break;
      }
      case 'mines': {
        for (let k = 0; k < 3 + Math.min(3, d); k++) this.addEnemy('mine', 40 + r() * (W - 80), -20 - k * 70, { vy: 45 + r() * 20, a: r() * 6.28 });
        break;
      }
      case 'carrier': {
        const left = r() < 0.5;
        this.addEnemy('carrier', left ? -40 : W + 40, 120 + r() * 140, { vx: left ? 75 : -75, a: r() * 6.28 });
        break;
      }
      case 'interceptors': {
        for (let k = 0; k < 4 + Math.min(2, d); k++)
          this.addEnemy('interceptor', 60 + r() * (W - 120), -20, { vy: 200 + 10 * d, vx: k % 2 ? 150 : -150, a: 0.3 + r() * 0.3, t: -k * 0.35 });
        break;
      }
      case 'bomber': {
        const n = d >= 2 ? 2 : 1;
        for (let k = 0; k < n; k++) this.addEnemy('bomber', n === 1 ? W / 2 : W * (0.28 + 0.44 * k), -40, { vy: 38, b: r() * 6.28 });
        break;
      }
      case 'saucers': {
        // Three saucers circling a point that drifts down the screen (vx/b hold its x/y).
        const cx = 110 + r() * (W - 220);
        for (let k = 0; k < 3; k++) this.addEnemy('saucer', cx, -100, { vx: cx, b: -70, a: (k / 3) * Math.PI * 2 });
        break;
      }
      case 'lancers': {
        const n = 3 + Math.min(1, d);
        for (let k = 0; k < n; k++) this.addEnemy('lancer', (W * (k + 1)) / (n + 1), -20, { b: 110 + r() * 90, t: -k * 0.45 });
        break;
      }
    }
  }

  private shoot(x: number, y: number, angle: number, speed: number, color = '#ff4fd8', r = 4.5) {
    this.eshots.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, r, color });
    this.sound.enemyShot();
  }

  private updateEnemies(dt: number, dy: number) {
    const pl = this.player;
    const d = this.difficulty;
    const demo = this.state === 'title';
    const calm = demo || this.phase === 'clear' || this.phase === 'warp' || this.phase === 'bossDying' || this.bombT > 0;
    for (const e of this.enemies) {
      if (e.dead) continue;
      e.t += dt;
      e.flash = Math.max(0, e.flash - dt);
      if (e.t < 0) continue;
      if (e.ground) e.y = screenY(e.p, this.scroll);
      const aim = Math.atan2(pl.y - e.y, pl.x - e.x);
      const canFire = !calm && pl.alive && e.y > 10 && e.y < H - 150;
      e.fireT -= dt;
      switch (e.kind) {
        case 'dart':
          e.y += e.vy * dt;
          if (e.a) e.x += Math.cos(e.t * e.a) * e.b * dt;
          if (canFire && e.fireT <= 0) {
            e.fireT = rand(2.2, 4.5) - d * 0.2;
            if (e.y < H * 0.55 && Math.random() < 0.45 + d * 0.08) this.shoot(e.x, e.y + 8, aim, 170 + 15 * d);
          }
          break;
        case 'swooper': {
          const sp = 240 + d * 10;
          let ang = Math.atan2(e.vy, e.vx);
          if (e.t < 1.7 && pl.alive) ang += clamp(wrap(aim - ang), -2.6 * dt, 2.6 * dt);
          e.vx = Math.cos(ang) * sp;
          e.vy = Math.sin(ang) * sp;
          e.x += e.vx * dt;
          e.y += e.vy * dt;
          e.angle = ang;
          if (canFire && e.fireT <= 0 && e.t > 0.6) {
            e.fireT = 99;
            this.shoot(e.x, e.y, aim, 190 + 15 * d);
          }
          break;
        }
        case 'gunship':
          if (e.t < 9) e.y += (e.a - e.y) * Math.min(1, dt * 1.5);
          else e.y += 70 * dt;
          e.x = clamp(e.x + Math.cos(e.t * 0.9 + e.b) * 70 * dt, 40, W - 40);
          if (canFire && e.fireT <= 0) {
            e.fireT = 1.5 - d * 0.08;
            const n = d >= 3 ? 5 : 3;
            for (let k = 0; k < n; k++) this.shoot(e.x, e.y + 22, aim + (k - (n - 1) / 2) * 0.22, 170 + 12 * d, '#ffb13d');
            this.fx.glow(e.x, e.y + 22, '#ffb13d', 16, 0.15);
          }
          break;
        case 'mine':
          e.y += e.vy * dt;
          e.x += Math.sin(e.t * 1.5 + e.a) * 20 * dt;
          e.angle += dt * 2;
          break;
        case 'carrier':
          e.x += e.vx * dt;
          e.y += Math.sin(e.t * 2 + e.a) * 15 * dt;
          break;
        case 'emissile': {
          const sp = 170 + 15 * d;
          if (e.t < 1.8 && pl.alive) e.angle += clamp(wrap(aim - e.angle), -1.9 * dt, 1.9 * dt);
          e.x += Math.cos(e.angle) * sp * dt;
          e.y += Math.sin(e.angle) * sp * dt;
          this.fx.glow(e.x - Math.cos(e.angle) * 10, e.y - Math.sin(e.angle) * 10, '#ff7a3d', 6, 0.15);
          if (Math.random() < 0.4) this.fx.smoke(e.x - Math.cos(e.angle) * 10, e.y - Math.sin(e.angle) * 10, 1, 3);
          break;
        }
        case 'turret':
        case 'twin':
          e.angle += clamp(wrap(aim - e.angle), -2.4 * dt, 2.4 * dt);
          e.open = Math.max(0, e.open - dt);
          if (canFire && e.fireT <= 0 && dist2(e.x, e.y, pl.x, pl.y) > 90 * 90) {
            e.fireT = (e.kind === 'twin' ? 2.1 : 2.5 - d * 0.15) * rand(0.75, 1.25);
            const tx = e.x + Math.cos(e.angle) * 16;
            const ty = e.y + Math.sin(e.angle) * 16;
            if (e.kind === 'twin')
              for (const s of [-5, 5]) this.shoot(tx - Math.sin(e.angle) * s, ty + Math.cos(e.angle) * s, e.angle, 170 + 12 * d, '#ffb13d');
            else this.shoot(tx, ty, e.angle, 160 + 12 * d);
            this.fx.glow(tx, ty, '#ffcc55', 12, 0.12, true);
            e.open = 0.12;
          }
          break;
        case 'silo':
          if (canFire && e.fireT <= 0 && !e.b) e.b = 1;
          if (e.b) {
            e.open = Math.min(1, e.open + dt * 2.5);
            if (e.open >= 1) {
              this.addEnemy('emissile', e.x, e.y, { angle: -Math.PI / 2 + rand(-0.4, 0.4) });
              this.fx.smoke(e.x, e.y, 4, 6, true);
              this.fx.glow(e.x, e.y, '#ff7a3d', 22, 0.3, true);
              e.b = 0;
              e.fireT = 3.8 - d * 0.25;
            }
          } else e.open = Math.max(0, e.open - dt * 1.5);
          break;
        case 'bunker':
          e.open = Math.max(0, e.open - dt);
          if (canFire && e.fireT <= 0) {
            e.fireT = 3.4 - d * 0.2;
            const n = 8 + d;
            for (let k = 0; k < n; k++) this.shoot(e.x, e.y, (k / n) * Math.PI * 2 + e.t, 110 + 10 * d, '#ff5a5a');
            e.open = 0.4;
          }
          break;
        case 'generator':
          e.angle += dt;
          break;
        case 'interceptor':
          e.y += e.vy * dt;
          e.x += e.vx * dt;
          if ((e.a -= dt) <= 0 || e.x < 20 || e.x > W - 20) {
            e.a = 0.55;
            e.vx = e.x < 20 ? Math.abs(e.vx) : e.x > W - 20 ? -Math.abs(e.vx) : -e.vx;
          }
          if (canFire && e.fireT <= 0) {
            e.fireT = rand(1.6, 2.8);
            for (const s of [-6, 6]) this.shoot(e.x + s, e.y + 10, Math.PI / 2, 230 + 15 * d, '#5ff3f0', 3.5);
          }
          break;
        case 'bomber':
          e.y += e.vy * dt;
          e.x += Math.sin(e.t * 0.6 + e.b) * 25 * dt;
          if (canFire && e.fireT <= 0) {
            e.fireT = 2.4 - d * 0.12;
            for (let k = 0; k < 5; k++) this.shoot(e.x, e.y + 24, Math.PI / 2 + (k - 2) * 0.3, 115 + 8 * d, '#b28cff', 5.5);
            this.fx.glow(e.x, e.y + 22, '#b28cff', 20, 0.2);
          }
          break;
        case 'saucer': {
          e.b += 45 * dt;
          const ang = e.t * 1.8 + e.a;
          e.x = e.vx + Math.cos(ang) * 62;
          e.y = e.b + Math.sin(ang) * 40;
          e.angle += dt * 3;
          if (canFire && e.fireT <= 0) {
            e.fireT = 2.6 - d * 0.1;
            const n = 6 + Math.floor(d / 2);
            for (let k = 0; k < n; k++) this.shoot(e.x, e.y, (k / n) * Math.PI * 2 + e.t, 105 + 8 * d, '#7cff6b', 4);
          }
          break;
        }
        case 'lancer':
          if (e.a === 0) {
            // drop in, then hover
            e.y += (e.b - e.y) * Math.min(1, dt * 3);
            if (Math.abs(e.b - e.y) < 3) e.a = 1;
          } else if (e.a === 1) {
            // aim (the warning line shows where it will go), then lock on and dash
            e.open += dt;
            if (e.open < 0.6 && pl.alive) e.angle = aim;
            if (e.open >= 0.95) {
              e.a = 2;
              e.vx = Math.cos(e.angle) * (480 + 20 * d);
              e.vy = Math.sin(e.angle) * (480 + 20 * d);
              this.fx.glow(e.x, e.y, '#ff6a3d', 18, 0.2);
            }
          } else {
            e.x += e.vx * dt;
            e.y += e.vy * dt;
            this.fx.glow(e.x - e.vx * 0.03, e.y - e.vy * 0.03, '#ff6a3d', 8, 0.25);
          }
          break;
        case 'flak':
          e.angle += clamp(wrap(aim - e.angle), -2.6 * dt, 2.6 * dt);
          e.open = Math.max(0, e.open - dt);
          if (canFire && e.fireT <= 0 && !e.b) {
            e.fireT = 3.2 - d * 0.2;
            e.b = 3; // shots left in this burst
          }
          if (e.b && (e.a -= dt) <= 0) {
            e.a = 0.13;
            e.b--;
            const tx = e.x + Math.cos(e.angle) * 16;
            const ty = e.y + Math.sin(e.angle) * 16;
            this.shoot(tx, ty, e.angle, 200 + 12 * d, '#ff7a3d', 3.5);
            this.fx.glow(tx, ty, '#ffcc55', 10, 0.1, true);
            e.open = 0.08;
          }
          break;
        case 'spinner':
          e.angle += dt * 1.4;
          if (canFire && e.fireT <= 0) {
            e.fireT = 1.15 - d * 0.06;
            for (let k = 0; k < 4; k++) this.shoot(e.x, e.y, e.angle + (k * Math.PI) / 2, 115 + 8 * d, '#ff4fd8', 4);
          }
          break;
        case 'cannon':
          e.angle += clamp(wrap(aim - e.angle), -1.2 * dt, 1.2 * dt);
          e.open = Math.max(0, e.open - dt);
          if (canFire && e.fireT <= 0) {
            e.fireT = 3.6 - d * 0.2;
            const tx = e.x + Math.cos(e.angle) * 30;
            const ty = e.y + Math.sin(e.angle) * 30;
            this.shoot(tx, ty, e.angle, 135 + 10 * d, '#ff7a3d', 8);
            this.fx.glow(tx, ty, '#ffcc55', 26, 0.2, true);
            this.fx.smoke(tx, ty, 3, 5, true);
            this.fx.shake(0.08);
            e.open = 0.25;
          }
          break;
        case 'radar':
          e.angle += dt * 2.2;
          break;
      }
      if (!e.ground && !demo && pl.alive && pl.invuln <= 0 && dist2(e.x, e.y, pl.x, pl.y) < (e.r * 0.8 + PLAYER.bodyR) ** 2) {
        this.killPlayer();
        this.damage(e, 20);
      }
      const out = e.ground ? e.y > H + 60 : e.t > 1.5 && (e.y > H + 60 || e.y < -170 || e.x < -100 || e.x > W + 100);
      if (out) e.dead = true;
    }
    this.enemies = this.enemies.filter((e) => !e.dead);
  }

  private damage(e: Enemy, amount: number) {
    if (e.dead) return;
    e.hp -= amount;
    e.flash = 0.07;
    if (e.hp <= 0) this.destroy(e);
    else this.sound.hit();
  }

  private destroy(e: Enemy) {
    e.dead = true;
    const st = STATS[e.kind];
    this.addScore(e.score, e.x, e.y - 10);
    this.fx.explode(e.x, e.y, st.power, e.ground ? '#ffb13d' : '#ff7a3d', e.ground);
    this.sound.explode(st.power);
    if (e.ground) this.base.scorch(e.x, e.p, e.r * 1.5 + 6);
    const d = this.difficulty;
    switch (e.kind) {
      case 'mine':
        if (this.bombT <= 0) for (let k = 0; k < 6 + d; k++) this.shoot(e.x, e.y, (k / (6 + d)) * Math.PI * 2, 110 + 8 * d, '#ff5a5a', 4);
        break;
      case 'carrier': {
        const r = Math.random();
        this.drop(e.x, e.y, this.arms.options < MAX_OPTIONS && r < 0.2 ? 'option' : r < 0.34 ? 'bomb' : 'weapon');
        break;
      }
      case 'gunship':
        if (Math.random() < 0.4) this.drop(e.x, e.y, 'weapon');
        break;
      case 'bunker':
        this.drop(e.x, e.y, Math.random() < 0.5 ? 'weapon' : 'medal');
        break;
      case 'generator':
        for (let k = 0; k < 4; k++) this.fx.explode(e.x + rand(-26, 26), e.y + rand(-26, 26), 2, this.theme.accent, true);
        this.fx.ring(e.x, e.y, 120, this.theme.accent, 0.6, 4);
        this.fx.flashScreen(0.25, this.theme.accent);
        for (let k = 0; k < 3; k++) this.drop(e.x + (k - 1) * 18, e.y, 'medal');
        break;
      case 'bomber':
        if (Math.random() < 0.35) this.drop(e.x, e.y, 'weapon');
        break;
      case 'cannon':
        this.drop(e.x, e.y, Math.random() < 0.3 ? 'weapon' : 'medal');
        break;
      case 'radar':
        this.drop(e.x - 10, e.y, 'medal');
        this.drop(e.x + 10, e.y, 'medal');
        break;
      case 'turret':
      case 'twin':
      case 'silo':
      case 'flak':
      case 'spinner':
        if (Math.random() < 0.3) this.drop(e.x, e.y, 'medal');
        break;
    }
  }

  private drop(x: number, y: number, kind: Item['kind']) {
    this.items.push({ x, y, vx: rand(-30, 30), vy: kind === 'medal' ? 0 : -60, kind, t: 0, phase: Math.floor(Math.random() * 3) });
  }

  // ================================================================== boss

  private spawnBoss() {
    const d = this.difficulty;
    const part = (dx: number, dy: number, r: number, hp: number, core: boolean): BossPart => ({ dx, dy, r, hp, max: hp, alive: true, flash: 0, angle: Math.PI / 2, core, fireT: rand(1, 2) });
    this.boss = {
      x: W / 2,
      y: -110,
      t: 0,
      entered: false,
      parts: [part(0, 8, 30, 260 + 80 * d, true), part(-92, 22, 20, 70 + 20 * d, false), part(92, 22, 20, 70 + 20 * d, false)],
      pattern: 0,
      patternT: 0,
      fireT: 1.2,
      spin: 0,
    };
  }

  private updateBoss(dt: number) {
    const b = this.boss;
    if (!b) return;
    b.t += dt;
    for (const p of b.parts) p.flash = Math.max(0, p.flash - dt);
    if (this.phase === 'bossDying') {
      b.y += 12 * dt;
      if (Math.random() < dt * 16) {
        this.fx.explode(b.x + rand(-140, 140), b.y + rand(-60, 60), Math.random() < 0.3 ? 3 : 2, Math.random() < 0.5 ? this.theme.boss : '#ffb13d');
        this.sound.explode(2);
      }
      return;
    }
    if (!b.entered) {
      b.y += (150 - b.y) * Math.min(1, dt * 1.2);
      if (b.t > 3) b.entered = true;
      return;
    }
    const bt = b.t - 3;
    b.x = W / 2 + Math.sin(bt * 0.45) * 80;
    b.y = 150 + Math.sin(bt * 0.9) * 14;
    const pl = this.player;
    if (!pl.alive) return;
    const d = this.difficulty;
    const [core, ...guns] = b.parts;
    const enraged = guns.every((g) => !g.alive);
    const rate = enraged ? 0.8 : 1;
    for (const g of guns) {
      if (!g.alive) continue;
      const gx = b.x + g.dx;
      const gy = b.y + g.dy;
      const aim = Math.atan2(pl.y - gy, pl.x - gx);
      g.angle += clamp(wrap(aim - g.angle), -3 * dt, 3 * dt);
      g.fireT -= dt;
      if (g.fireT <= 0) {
        g.fireT = (1.1 - d * 0.08) * rand(0.8, 1.2);
        for (const s of [-0.13, 0.13]) this.shoot(gx + Math.cos(g.angle) * 18, gy + Math.sin(g.angle) * 18, g.angle + s, 200 + 15 * d, '#ffb13d');
        this.fx.glow(gx + Math.cos(g.angle) * 18, gy + Math.sin(g.angle) * 18, '#ffcc55', 14, 0.12);
      }
    }
    if (!core?.alive) return;
    const patterns = BOSS_PATTERNS[this.stage]!;
    b.patternT += dt;
    if (b.patternT > 4.5) {
      b.pattern = (b.pattern + 1) % patterns.length;
      b.patternT = 0;
      b.fireT = 0.6;
    }
    b.fireT -= dt;
    if (b.fireT > 0) return;
    const cx = b.x + core.dx;
    const cy = b.y + core.dy;
    const aim = Math.atan2(pl.y - cy, pl.x - cx);
    switch (patterns[b.pattern]) {
      // Every pattern keeps clear gaps (at least ~0.26 rad / 15°) between bullets to slip through.
      case 'fan': {
        b.fireT = 0.85 * rate;
        const n = 5 + Math.min(2, Math.floor(d / 2));
        for (let k = 0; k < n; k++) this.shoot(cx, cy + 20, aim + (k - (n - 1) / 2) * 0.27, 165 + 8 * d, this.theme.boss);
        break;
      }
      case 'ring': {
        b.fireT = 1.2 * rate;
        const n = 12 + Math.min(4, d);
        for (let k = 0; k < n; k++) this.shoot(cx, cy, b.t + (k / n) * Math.PI * 2, 115 + 6 * d, '#ff5a5a');
        break;
      }
      case 'spiral': {
        b.fireT = 0.17 * rate;
        b.spin += 0.42;
        const arms = d >= 5 ? 4 : 3;
        for (let k = 0; k < arms; k++) this.shoot(cx, cy, b.spin + (k / arms) * Math.PI * 2, 140 + 6 * d, '#b28cff', 4);
        break;
      }
      case 'burst':
        b.fireT = 1.1 * rate;
        for (let k = 0; k < 3; k++) this.shoot(cx, cy + 20, aim, 170 + k * 50, '#ffffff', 5);
        break;
    }
    this.fx.glow(cx, cy, this.theme.boss, 30, 0.15);
  }

  private damagePart(part: BossPart, amount: number) {
    const b = this.boss;
    if (!b || !b.entered || !part.alive || this.phase !== 'boss') return;
    part.hp -= amount;
    part.flash = 0.06;
    this.sound.hit();
    if (part.hp > 0) return;
    part.alive = false;
    const px = b.x + part.dx;
    const py = b.y + part.dy;
    this.fx.explode(px, py, part.core ? 4 : 3, this.theme.boss);
    this.sound.explode(3);
    this.addScore(part.core ? 20_000 : 5000, px, py - 20, '#ffdd33');
    if (part.core) {
      b.parts.forEach((p) => (p.alive = false));
      this.setPhase('bossDying');
      this.cancelBullets();
      this.fx.flashScreen(0.6, '#ffffff');
      this.stopLaser();
    }
  }

  private finishBoss() {
    const b = this.boss!;
    this.fx.explode(b.x, b.y, 4, '#ffffff');
    this.fx.explode(b.x, b.y, 4, this.theme.boss);
    this.fx.ring(b.x, b.y, 400, '#ffffff', 1.2, 6);
    this.fx.flashScreen(1, '#ffffff');
    this.fx.shake(1);
    this.sound.bomb();
    for (let k = 0; k < 8; k++) this.drop(b.x + rand(-100, 100), b.y + rand(-40, 40), 'medal');
    this.boss = null;
    const bonus = 10_000 * (this.stage + 1) * (this.loop + 1);
    this.addScore(bonus);
    this.setPhase('clear');
    this.showBanner('STAGE CLEAR', `BONUS ${bonus.toLocaleString()}`, 3.4, '#ffdd33');
  }

  // ================================================================== shots and pickups

  private targetPos(t: Target) {
    if ('e' in t) return t.e.dead ? null : { x: t.e.x, y: t.e.y };
    const b = this.boss;
    return b && t.part.alive ? { x: b.x + t.part.dx, y: b.y + t.part.dy } : null;
  }

  private nearestTarget(x: number, y: number): Target | null {
    let best: Target | null = null;
    let bestD = Infinity;
    for (const e of this.enemies) {
      if (e.dead || e.t < 0 || e.y < 0 || e.y > H - 20) continue;
      const d = dist2(x, y, e.x, e.y) + (e.y > y ? 200_000 : 0);
      if (d < bestD) {
        bestD = d;
        best = { e };
      }
    }
    const b = this.boss;
    if (b?.entered)
      for (const part of b.parts) {
        if (!part.alive) continue;
        const d = dist2(x, y, b.x + part.dx, b.y + part.dy);
        if (d < bestD) {
          bestD = d;
          best = { part };
        }
      }
    return best;
  }

  private updateShots(dt: number) {
    const b = this.boss;
    const keep: Shot[] = [];
    for (const s of this.shots) {
      s.life -= dt;
      if (s.kind === 'missile') {
        s.retarget -= dt;
        let tp = s.tgt ? this.targetPos(s.tgt) : null;
        if (!tp || s.retarget <= 0) {
          s.tgt = this.nearestTarget(s.x, s.y);
          s.retarget = 0.25;
          tp = s.tgt ? this.targetPos(s.tgt) : null;
        }
        let ang = Math.atan2(s.vy, s.vx);
        if (tp) ang += clamp(wrap(Math.atan2(tp.y - s.y, tp.x - s.x) - ang), -7 * dt, 7 * dt);
        else ang += clamp(wrap(-Math.PI / 2 - ang), -4 * dt, 4 * dt);
        const sp = Math.min(560, Math.hypot(s.vx, s.vy) + 900 * dt);
        s.vx = Math.cos(ang) * sp;
        s.vy = Math.sin(ang) * sp;
        this.fx.glow(s.x, s.y, s.color, 5, 0.2);
        if (Math.random() < 0.35) this.fx.smoke(s.x, s.y, 1, 2);
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (s.life <= 0 || s.y < -30 || s.y > H + 30 || s.x < -30 || s.x > W + 30) continue;

      let hit = false;
      for (const e of this.enemies) {
        if (e.dead || e.t < 0) continue;
        if (dist2(s.x, s.y, e.x, e.y) < (e.r + 4) ** 2) {
          this.damage(e, s.dmg);
          this.fx.sparks(s.x, s.y - 4, s.color, 3, 140, 0.2, 1.3, e.ground, -Math.PI / 2, 1.2);
          hit = true;
          break;
        }
      }
      if (!hit && b?.entered && this.phase === 'boss') {
        for (const part of b.parts) {
          if (part.alive && dist2(s.x, s.y, b.x + part.dx, b.y + part.dy) < (part.r + 4) ** 2) {
            this.damagePart(part, s.dmg);
            this.fx.sparks(s.x, s.y - 4, s.color, 3, 140, 0.2, 1.3, false, -Math.PI / 2, 1.2);
            hit = true;
            break;
          }
        }
        // The armoured hull soaks up shots.
        if (!hit && Math.abs(s.x - b.x) < 140 && s.y - b.y < 50 && s.y - b.y > -70) {
          hit = true;
          this.sound.ping();
          this.fx.sparks(s.x, s.y, '#ffffff', 2, 150, 0.18, 1.2, false, Math.PI / 2, 1.3);
        }
      }
      if (hit) {
        if (s.kind === 'missile') this.fx.explode(s.x, s.y, 1, s.color);
        continue;
      }
      keep.push(s);
    }
    this.shots = keep;
  }

  private updateEShots(dt: number) {
    const pl = this.player;
    const keep: EShot[] = [];
    for (const b of this.eshots) {
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.x < -20 || b.x > W + 20 || b.y < -20 || b.y > H + 20) continue;
      if (pl.alive && pl.invuln <= 0 && dist2(b.x, b.y, pl.x, pl.y) < (b.r + PLAYER.hitR) ** 2) {
        this.killPlayer();
        continue;
      }
      keep.push(b);
    }
    this.eshots = keep;
  }

  private weaponOf(it: Item): PickupKind {
    return WEAPONS[(Math.floor(it.t / 1.4) + it.phase) % WEAPONS.length]!;
  }

  private updateItems(dt: number, dy: number) {
    const pl = this.player;
    const keep: Item[] = [];
    for (const it of this.items) {
      it.t += dt;
      if (it.kind === 'medal') it.y += dy + 25 * dt;
      else {
        it.vy = Math.min(55, it.vy + 140 * dt);
        it.x += it.vx * dt;
        it.y += it.vy * dt;
        if (it.x < 16 || it.x > W - 16) {
          it.vx = -it.vx;
          it.x = clamp(it.x, 16, W - 16);
        }
      }
      if (pl.alive) {
        const d = dist2(it.x, it.y, pl.x, pl.y);
        // a gentle magnet, so pickups are easy to grab on a tablet too
        if (d < 80 * 80) {
          it.x += (pl.x - it.x) * Math.min(1, dt * 4);
          it.y += (pl.y - it.y) * Math.min(1, dt * 4);
        }
        if (d < PLAYER.pickupR ** 2) {
          this.collect(it);
          continue;
        }
      }
      if (it.y > H + 30) {
        if (it.kind === 'medal') this.medalChain = 0;
        continue;
      }
      keep.push(it);
    }
    this.items = keep;
  }

  private collect(it: Item) {
    const pl = this.player;
    if (it.kind === 'medal') {
      const v = medalValue(this.medalChain++);
      this.addScore(v, it.x, it.y - 12, '#ffdd33');
      this.fx.sparks(it.x, it.y, '#ffdd33', 8, 120, 0.3);
      this.sound.medal();
      return;
    }
    const kind = it.kind === 'weapon' ? this.weaponOf(it) : it.kind;
    const { arms, maxed } = applyPickup(this.arms, kind);
    this.arms = arms;
    const color = kind === 'bomb' ? '#ff5a5a' : kind === 'option' ? '#9fc4ff' : WEAPON_INFO[kind].color;
    let label = kind === 'bomb' ? 'BOMB +1' : kind === 'option' ? 'OPTION POD' : `${WEAPON_INFO[kind].name} LV${arms.level}${arms.level === MAX_LEVEL ? ' MAX' : ''}`;
    if (maxed) {
      this.addScore(5000);
      label = '+5000';
    }
    this.fx.popup(pl.x, pl.y - 36, label, color, true);
    this.fx.ring(pl.x, pl.y, 60, color, 0.45, 3);
    this.fx.sparks(pl.x, pl.y, color, 14, 200, 0.4);
    this.sound.pickup();
  }

  // ================================================================== drawing

  draw(ctx: CanvasRenderingContext2D, rs: number) {
    ctx.setTransform(rs, 0, 0, rs, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    const off = this.fx.offset();
    ctx.save();
    ctx.translate(off.x, off.y);

    this.backdrop.draw(ctx, this.warp);
    // The base falls away below as the ship jumps to the next stage.
    const baseAlpha = this.phase === 'warp' ? Math.max(0, 1 - this.phaseT * 1.2) : 1;
    if (baseAlpha > 0) {
      ctx.globalAlpha = baseAlpha;
      this.base.draw(ctx, this.scroll);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'lighter';
      this.base.drawLights(ctx, this.scroll, this.t);
      ctx.globalCompositeOperation = 'source-over';
    }

    for (const e of this.enemies) if (e.ground && e.t >= 0) this.drawEnemy(ctx, e);
    this.fx.drawUnder(ctx);
    this.drawItems(ctx);
    // shadows of everything flying, cast down onto the base
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    for (const e of this.enemies) if (!e.ground && e.t >= 0) this.shadow(ctx, e.x, e.y, e.r);
    if (this.player.alive && this.state !== 'title') this.shadow(ctx, this.player.x, this.player.y, 14);
    for (const e of this.enemies) if (!e.ground && e.t >= 0) this.drawEnemy(ctx, e);
    this.drawBoss(ctx);
    this.drawShots(ctx);
    this.drawPlayer(ctx);
    this.drawEShots(ctx);
    this.fx.drawOver(ctx);
    ctx.restore();

    this.fx.drawFlash(ctx, W, H);
    this.fx.drawPopups(ctx);
    if (this.state === 'title') this.drawTitle(ctx);
    else this.drawHud(ctx);
    if (this.banner) this.drawBanner(ctx);
    if (this.state === 'gameover') this.drawGameOver(ctx);
    if (this.paused) this.drawPaused(ctx);
  }

  private shadow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
    ctx.beginPath();
    ctx.ellipse(x + 14, y + 20, r * 0.9, r * 0.6, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawEnemy(ctx: CanvasRenderingContext2D, e: Enemy) {
    const S = this.sprites;
    const T = (s: SpriteSet[keyof SpriteSet]) => tinted(s, e.hue);
    const f = e.flash > 0;
    const add = (fn: () => void) => {
      ctx.globalCompositeOperation = 'lighter';
      fn();
      ctx.globalCompositeOperation = 'source-over';
    };
    switch (e.kind) {
      case 'dart':
        add(() => drawGlow(ctx, '#ff7a3d', e.x, e.y - 12, 8, 0.8));
        drawSprite(ctx, T(S.dart), e.x, e.y, 0, f);
        break;
      case 'swooper':
        drawSprite(ctx, T(S.swooper), e.x, e.y, e.angle - Math.PI / 2, f);
        break;
      case 'gunship':
        add(() => {
          drawGlow(ctx, '#7cff6b', e.x - 28, e.y - 18, 9, 0.7);
          drawGlow(ctx, '#7cff6b', e.x + 28, e.y - 18, 9, 0.7);
        });
        drawSprite(ctx, T(S.gunship), e.x, e.y, 0, f);
        break;
      case 'mine':
        drawSprite(ctx, T(S.mine), e.x, e.y, e.angle, f);
        add(() => drawGlow(ctx, '#ff3a3a', e.x, e.y, 12, 0.5 + 0.5 * Math.sin(this.t * 10)));
        break;
      case 'carrier':
        drawSprite(ctx, T(S.carrier), e.x, e.y, e.vx > 0 ? Math.PI / 2 : -Math.PI / 2, f);
        add(() => drawGlow(ctx, '#5ff3f0', e.x - Math.sign(e.vx) * 30, e.y, 10, 0.8));
        break;
      case 'emissile':
        drawSprite(ctx, S.enemyMissile, e.x, e.y, e.angle + Math.PI / 2, f);
        break;
      case 'turret':
        drawSprite(ctx, S.turretBase, e.x, e.y, 0, f);
        drawSprite(ctx, S.turretBarrel, e.x + Math.cos(e.angle) * (4 - e.open * 20), e.y + Math.sin(e.angle) * (4 - e.open * 20), e.angle, f);
        break;
      case 'twin':
        drawSprite(ctx, S.twinBase, e.x, e.y, 0, f);
        drawSprite(ctx, S.twinBarrel, e.x + Math.cos(e.angle) * (1 - e.open * 20), e.y + Math.sin(e.angle) * (1 - e.open * 20), e.angle, f);
        break;
      case 'silo':
        drawSprite(ctx, S.silo, e.x, e.y, 0, f);
        if (e.open > 0) {
          ctx.fillStyle = '#05060a';
          ctx.beginPath();
          ctx.arc(e.x, e.y, 9 * e.open, 0, Math.PI * 2);
          ctx.fill();
          add(() => drawGlow(ctx, '#ff7a3d', e.x, e.y, 14 * e.open, e.open));
        }
        break;
      case 'bunker':
        drawSprite(ctx, S.bunker, e.x, e.y, 0, f);
        add(() => drawGlow(ctx, '#ff5a5a', e.x, e.y, 16 + e.open * 30, 0.35 + e.open));
        break;
      case 'generator':
        drawSprite(ctx, S.generator, e.x, e.y, 0, f);
        add(() => drawGlow(ctx, this.theme.accent, e.x, e.y, 22 + Math.sin(this.t * 5) * 5, 0.8));
        break;
      case 'interceptor':
        add(() => drawGlow(ctx, '#4fb4ff', e.x, e.y - 13, 7, 0.8));
        drawSprite(ctx, T(S.interceptor), e.x, e.y, clamp(-e.vx / 900, -0.25, 0.25), f);
        break;
      case 'bomber':
        add(() => {
          for (const x of [-22, -10, 10, 22]) drawGlow(ctx, '#b28cff', e.x + x, e.y - 24, 8 + Math.random() * 3, 0.8);
        });
        drawSprite(ctx, T(S.bomber), e.x, e.y, 0, f);
        break;
      case 'saucer':
        add(() => drawGlow(ctx, '#7cff6b', e.x, e.y, 24, 0.35));
        drawSprite(ctx, T(S.saucer), e.x, e.y, e.angle, f);
        break;
      case 'lancer':
        if (e.a === 1) {
          // warning line: where it's about to dash
          const k = Math.min(1, e.open / 0.95);
          ctx.strokeStyle = rgba('#ff6a3d', 0.15 + 0.5 * k * (0.5 + 0.5 * Math.sin(this.t * 40)));
          ctx.lineWidth = 1 + k * 2;
          ctx.setLineDash([8, 6]);
          ctx.beginPath();
          ctx.moveTo(e.x, e.y);
          ctx.lineTo(e.x + Math.cos(e.angle) * 900, e.y + Math.sin(e.angle) * 900);
          ctx.stroke();
          ctx.setLineDash([]);
          add(() => drawGlow(ctx, '#ff6a3d', e.x, e.y, 10 + k * 16, 0.4 + k * 0.5));
        }
        drawSprite(ctx, T(S.lancer), e.x, e.y, e.angle - Math.PI / 2, f);
        break;
      case 'flak':
        drawSprite(ctx, S.flakBase, e.x, e.y, 0, f);
        drawSprite(ctx, S.flakBarrel, e.x + Math.cos(e.angle) * (2 - e.open * 30), e.y + Math.sin(e.angle) * (2 - e.open * 30), e.angle, f);
        break;
      case 'spinner':
        drawSprite(ctx, S.spinner, e.x, e.y, e.angle, f);
        add(() => drawGlow(ctx, '#ff4fd8', e.x, e.y, 12 + Math.sin(this.t * 8) * 3, 0.6));
        break;
      case 'cannon':
        drawSprite(ctx, S.cannonBase, e.x, e.y, 0, f);
        drawSprite(ctx, S.cannonBarrel, e.x + Math.cos(e.angle) * (8 - e.open * 30), e.y + Math.sin(e.angle) * (8 - e.open * 30), e.angle, f);
        break;
      case 'radar':
        drawSprite(ctx, S.radarBase, e.x, e.y, 0, f);
        drawSprite(ctx, S.radarDish, e.x, e.y, e.angle, f, 1, 0.6 + 0.4 * Math.abs(Math.cos(e.angle)));
        add(() => drawGlow(ctx, '#5ff3f0', e.x, e.y, 8, 0.5 + 0.5 * Math.sin(this.t * 6)));
        break;
    }
  }

  private drawBoss(ctx: CanvasRenderingContext2D) {
    const b = this.boss;
    if (!b) return;
    const S = this.sprites;
    const dying = this.phase === 'bossDying';
    // engine glows
    ctx.globalCompositeOperation = 'lighter';
    for (const x of [-40, 40]) drawGlow(ctx, this.theme.boss, b.x + x, b.y - 80, 22 + Math.random() * 6, 0.8);
    ctx.globalCompositeOperation = 'source-over';
    drawSprite(ctx, S.bossHull, b.x, b.y, 0, dying && Math.random() < 0.2);
    for (const p of b.parts) {
      const x = b.x + p.dx;
      const y = b.y + p.dy;
      if (p.core) {
        const pulse = 0.75 + 0.25 * Math.sin(this.t * 6);
        ctx.globalCompositeOperation = 'lighter';
        if (p.alive) {
          drawGlow(ctx, this.theme.boss, x, y, 48 * pulse, 0.9);
          drawGlow(ctx, '#ffffff', x, y, 18 * pulse, p.flash > 0 ? 1 : 0.7);
        }
        ctx.globalCompositeOperation = 'source-over';
        if (!p.alive) {
          ctx.fillStyle = '#120a0a';
          ctx.beginPath();
          ctx.arc(x, y, 26, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (p.alive) {
        drawSprite(ctx, S.twinBarrel, x + Math.cos(p.angle) * 4, y + Math.sin(p.angle) * 4, p.angle, p.flash > 0, 1.3, 1.3);
      } else {
        ctx.fillStyle = '#100c0c';
        ctx.beginPath();
        ctx.arc(x, y, 16, 0, Math.PI * 2);
        ctx.fill();
        if (Math.random() < 0.3) this.fx.smoke(x, y, 1, 6);
        if (Math.random() < 0.15) this.fx.sparks(x, y, '#ffb13d', 2, 120, 0.3);
      }
    }
  }

  private drawShots(ctx: CanvasRenderingContext2D) {
    ctx.globalCompositeOperation = 'lighter';
    for (const s of this.shots) {
      if (s.kind === 'missile') {
        drawSprite(ctx, this.sprites.missile, s.x, s.y, Math.atan2(s.vy, s.vx) + Math.PI / 2);
        drawGlow(ctx, s.color, s.x, s.y, 9, 0.7);
        continue;
      }
      drawGlow(ctx, s.color, s.x, s.y, s.kind === 'pod' ? 7 : 10, 0.85);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = s.kind === 'pod' ? 1.8 : 2.6;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(s.x - s.vx * 0.014, s.y - s.vy * 0.014);
      ctx.stroke();
    }
    // the laser beam
    const pl = this.player;
    if (pl.alive && pl.laser) {
      const { width } = laserStats(this.arms.level);
      const color = WEAPON_INFO.laser.color;
      const y0 = pl.y - 22;
      const flick = 0.85 + Math.random() * 0.15;
      const g = ctx.createLinearGradient(pl.x - width * 1.8, 0, pl.x + width * 1.8, 0);
      g.addColorStop(0, rgba(color, 0));
      g.addColorStop(0.5, rgba(color, 0.5 * flick));
      g.addColorStop(1, rgba(color, 0));
      ctx.fillStyle = g;
      ctx.fillRect(pl.x - width * 1.8, 0, width * 3.6, y0);
      ctx.fillStyle = rgba(color, 0.85);
      ctx.fillRect(pl.x - width / 2, 0, width, y0);
      ctx.fillStyle = rgba('#ffffff', 0.9 * flick);
      ctx.fillRect(pl.x - width / 5, 0, (width * 2) / 5, y0);
      for (let k = 0; k < 6; k++) {
        const y = y0 - ((this.t * 900 + k * 120) % y0);
        drawGlow(ctx, color, pl.x, y, width * 1.4, 0.5);
      }
      drawGlow(ctx, '#ffffff', pl.x, y0, width * 1.6, 0.9);
      drawGlow(ctx, color, pl.x, y0, width * 3, 0.7);
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  private drawPlayer(ctx: CanvasRenderingContext2D) {
    const pl = this.player;
    const title = this.state === 'title';
    if (!pl.alive && !title) return;
    if (!title && pl.invuln > 0 && Math.floor(this.t * 20) % 2) return;
    ctx.globalCompositeOperation = 'lighter';
    for (const ex of [-6, 6]) {
      const len = 10 + Math.random() * 8 + this.warp * 40;
      drawGlow(ctx, '#5ff3f0', pl.x + ex, pl.y + 24, 9 + this.warp * 6, 0.9);
      ctx.fillStyle = 'rgba(180,255,255,0.9)';
      ctx.beginPath();
      ctx.moveTo(pl.x + ex - 2.5, pl.y + 21);
      ctx.lineTo(pl.x + ex + 2.5, pl.y + 21);
      ctx.lineTo(pl.x + ex, pl.y + 21 + len);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    if (!title)
      for (let k = 0; k < this.arms.options; k++) {
        const p = this.pods[k]!;
        ctx.globalCompositeOperation = 'lighter';
        drawGlow(ctx, '#9fc4ff', p.x, p.y, 12, 0.6);
        ctx.globalCompositeOperation = 'source-over';
        drawSprite(ctx, this.sprites.pod, p.x, p.y, this.t * 3);
      }
    drawSprite(ctx, this.sprites.player, pl.x, pl.y, 0, false, 1 - Math.abs(pl.bank) * 0.28, 1);
    if (!title && (this.input.dragging || this.touch)) {
      ctx.globalCompositeOperation = 'lighter';
      drawGlow(ctx, '#ffffff', pl.x, pl.y + 2, 5, 0.8);
      ctx.globalCompositeOperation = 'source-over';
    }
  }

  private drawEShots(ctx: CanvasRenderingContext2D) {
    ctx.globalCompositeOperation = 'lighter';
    for (const b of this.eshots) drawGlow(ctx, b.color, b.x, b.y, b.r * 3.2, 0.95);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#ffffff';
    for (const b of this.eshots) {
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawItems(ctx: CanvasRenderingContext2D) {
    for (const it of this.items) {
      if (it.kind === 'medal') {
        const sx = Math.cos(it.t * 5);
        ctx.globalCompositeOperation = 'lighter';
        drawGlow(ctx, '#ffdd33', it.x, it.y, 14, 0.6);
        ctx.globalCompositeOperation = 'source-over';
        ctx.save();
        ctx.translate(it.x, it.y);
        ctx.scale(Math.abs(sx) < 0.15 ? 0.15 : sx, 1);
        ctx.beginPath();
        for (let k = 0; k < 10; k++) {
          const r = k % 2 ? 4 : 9;
          const a = (k / 10) * Math.PI * 2 - Math.PI / 2;
          ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fillStyle = sx > 0 ? '#ffdd33' : '#c89a20';
        ctx.fill();
        ctx.strokeStyle = '#fff6c8';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
        continue;
      }
      const kind = it.kind === 'weapon' ? this.weaponOf(it) : it.kind;
      const color = kind === 'bomb' ? '#ff5a5a' : kind === 'option' ? '#9fc4ff' : WEAPON_INFO[kind].color;
      const letter = kind === 'bomb' ? 'B' : kind === 'option' ? 'O' : WEAPON_INFO[kind].letter;
      ctx.globalCompositeOperation = 'lighter';
      drawGlow(ctx, color, it.x, it.y, 24 + Math.sin(it.t * 8) * 4, 0.7);
      ctx.globalCompositeOperation = 'source-over';
      const g = ctx.createRadialGradient(it.x - 4, it.y - 4, 1, it.x, it.y, 12);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.45, color);
      g.addColorStop(1, rgba(color, 0.5));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(it.x, it.y, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(it.x, it.y, 14, it.t * 4, it.t * 4 + Math.PI * 1.2);
      ctx.stroke();
      ctx.fillStyle = '#10131f';
      ctx.font = `900 13px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(letter, it.x, it.y + 1);
    }
  }

  // ------------------------------------------------------------------ HUD and screens

  private text(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, color = '#ffffff', weight = 700, align: CanvasTextAlign = 'center') {
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.lineWidth = Math.max(2, size / 5);
    ctx.strokeStyle = 'rgba(0,0,0,0.65)';
    ctx.strokeText(s, x, y);
    ctx.fillStyle = color;
    ctx.fillText(s, x, y);
  }

  private drawHud(ctx: CanvasRenderingContext2D) {
    this.text(ctx, String(this.score).padStart(8, '0'), W / 2, 22, 17, '#ffffff', 900);
    this.text(ctx, `HI ${String(this.hi).padStart(8, '0')}`, W / 2, 41, 9, '#8fa3c8', 700);

    // weapon
    const A = this.arms;
    const info = WEAPON_INFO[A.type];
    this.text(ctx, info.name, 14, H - 46, 10, info.color, 900, 'left');
    for (let k = 0; k < MAX_LEVEL; k++) {
      ctx.fillStyle = k < A.level ? info.color : 'rgba(255,255,255,0.15)';
      ctx.fillRect(14 + 72 + k * 11, H - 50, 8, 8);
    }
    // ships and bombs
    for (let k = 0; k < Math.min(6, this.lives); k++) drawSprite(ctx, this.sprites.player, 22 + k * 20, H - 22, 0, false, 0.38, 0.38);
    for (let k = 0; k < A.bombs; k++) {
      const x = 30 + Math.min(6, this.lives) * 20 + k * 18;
      ctx.fillStyle = '#ff5a5a';
      ctx.beginPath();
      ctx.arc(x, H - 22, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#10131f';
      ctx.font = `900 8px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText('B', x, H - 21.5);
    }
    // boss health
    const b = this.boss;
    if (b && this.phase === 'boss' && b.entered) {
      const total = b.parts.reduce((s, p) => s + p.max, 0);
      const left = b.parts.reduce((s, p) => s + Math.max(0, p.hp), 0);
      const w = 300;
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(W / 2 - w / 2 - 2, 54, w + 4, 9);
      ctx.fillStyle = this.theme.boss;
      ctx.fillRect(W / 2 - w / 2, 56, w * (left / total), 5);
    }
  }

  private drawBanner(ctx: CanvasRenderingContext2D) {
    const bn = this.banner!;
    const a = Math.min(1, bn.t * 3, (bn.dur - bn.t) * 2);
    if (bn.title === 'WARNING' && Math.floor(bn.t * 4) % 2) return;
    ctx.globalAlpha = Math.max(0, a);
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(0, H * 0.4 - 40, W, 80);
    ctx.fillStyle = rgba(bn.color, 0.8);
    ctx.fillRect(0, H * 0.4 - 40, W, 2);
    ctx.fillRect(0, H * 0.4 + 38, W, 2);
    this.text(ctx, bn.title, W / 2, H * 0.4 - 10, 30, bn.color, 900);
    this.text(ctx, bn.sub, W / 2, H * 0.4 + 20, 12, '#c8d4ee', 700);
    ctx.globalAlpha = 1;
  }

  private drawTitle(ctx: CanvasRenderingContext2D) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, 'rgba(3,4,12,0.8)');
    g.addColorStop(0.5, 'rgba(3,4,12,0.25)');
    g.addColorStop(1, 'rgba(3,4,12,0.7)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    const lg = ctx.createLinearGradient(W / 2 - 180, 0, W / 2 + 180, 0);
    lg.addColorStop(0, '#5ff3f0');
    lg.addColorStop(0.5, '#9d8cff');
    lg.addColorStop(1, '#ff4fd8');
    ctx.font = `900 54px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = '#5ff3f0';
    ctx.shadowBlur = 24;
    ctx.fillStyle = lg;
    ctx.fillText('SPACE', W / 2, 150);
    ctx.fillText('SHOOTER', W / 2, 210);
    ctx.shadowBlur = 0;
    this.text(ctx, 'STORM THE ORBITAL BASES', W / 2, 256, 12, '#c8d4ee', 700);
    if (Math.floor(this.t * 2) % 2 === 0) this.text(ctx, this.touch ? 'TAP TO START' : 'PRESS ENTER', W / 2, 340, 18, '#ffdd33', 900);
    const lines = this.touch
      ? ['DRAG ANYWHERE TO FLY', 'HOLD YOUR FINGER DOWN TO FIRE', 'BOMB BUTTON CLEARS THE SCREEN']
      : ['ARROWS / WASD  MOVE', 'SPACE / Z  FIRE   ·   X  BOMB', 'P  PAUSE   ·   OR DRAG WITH THE MOUSE'];
    lines.forEach((l, k) => this.text(ctx, l, W / 2, 392 + k * 20, 10, '#8fa3c8', 700));
    this.text(ctx, 'CAPSULES: S SPREAD · L LASER · H HOMING', W / 2, 470, 9, '#8fa3c8', 700);
    this.text(ctx, `HI ${String(this.hi).padStart(8, '0')}`, W / 2, H - 30, 11, '#ffffff', 700);
  }

  private drawGameOver(ctx: CanvasRenderingContext2D) {
    ctx.fillStyle = `rgba(3,4,12,${Math.min(0.6, this.overT)})`;
    ctx.fillRect(0, 0, W, H);
    this.text(ctx, 'GAME OVER', W / 2, H * 0.4, 36, '#ff4f6a', 900);
    this.text(ctx, `SCORE ${this.score.toLocaleString()}`, W / 2, H * 0.4 + 44, 14, '#ffffff', 700);
    if (this.newHi) this.text(ctx, 'NEW HIGH SCORE!', W / 2, H * 0.4 + 70, 13, '#ffdd33', 900);
    if (this.overT > 2 && Math.floor(this.t * 2) % 2 === 0) this.text(ctx, this.touch ? 'TAP TO CONTINUE' : 'PRESS ENTER', W / 2, H * 0.4 + 110, 14, '#c8d4ee', 700);
  }

  private drawPaused(ctx: CanvasRenderingContext2D) {
    ctx.fillStyle = 'rgba(3,4,12,0.6)';
    ctx.fillRect(0, 0, W, H);
    this.text(ctx, 'PAUSED', W / 2, H * 0.42, 32, '#ffffff', 900);
    this.text(ctx, this.touch ? 'TAP ▶ TO RESUME' : 'PRESS P TO RESUME', W / 2, H * 0.42 + 40, 12, '#8fa3c8', 700);
  }
}
