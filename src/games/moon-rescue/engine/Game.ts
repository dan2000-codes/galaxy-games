/**
 * The game: drop from the mothership through a belt of drifting rocks, land on a pad, pick up a
 * stranded astronaut, then climb back while the rocks hatch into aliens that shoot, and dock.
 * Repeat until everyone on the moon is home.
 */
import {
  ALIEN_COLORS,
  drawAlien,
  drawAstronaut,
  drawLander,
  drawMothership,
  drawPad,
  drawRock,
  paintRocks,
  paintSky,
  paintTerrain,
} from './art';
import type { Sound } from './audio';
import { BELT, DOCK_TOLERANCE, DOCK_Y, EXTRA_EVERY, H, HUD_H, LANDER, PER_WAVE, SCORE, SHIP, SURFACE, W } from './constants';
import { Fx, drawGlow, rgba } from './fx';
import type { Input } from './input';
import { dockCheck, dockScore, groundY, laneX, makeLanes, makeTerrain, resolveBumps, rng, touchdown, waveConfig, type Pad, type Terrain, type Wave } from './rules';

const HI_KEY = 'moon-rescue:hi';
const FONT = "'Orbitron', sans-serif";

interface Item {
  u: number;
  /** Its own pace: a multiple of the lane's speed. */
  sp: number;
  r: number;
  rot: number;
  spin: number;
  variant: number;
  alive: boolean;
  /** Alien kind (0 saucer, 1 stalker, 2 jelly) it hatches into. */
  kind: number;
  /** 0 = rock, 1 = alien; animates between them. */
  hatch: number;
  cd: number;
  phase: number;
}
interface Lane {
  y: number;
  speed: number;
  items: Item[];
}
interface Shot {
  x: number;
  y: number;
  vx: number;
  vy: number;
}
interface Meteor {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  /** Seconds of warning left before it falls. */
  warn: number;
}
interface Walker {
  x: number;
  y: number;
  pad: Pad;
}

type Phase = 'docked' | 'flying' | 'landed' | 'docking' | 'dead' | 'clear';
interface Intent {
  steer: number;
  thrust: number;
  /** Pushing down: dive / brake a climb. */
  dive: boolean;
  fire: boolean;
  launch: boolean;
}

function loadHi() {
  try {
    return Number(localStorage.getItem(HI_KEY)) || 10_000;
  } catch {
    return 10_000;
  }
}

const wrap = (u: number) => ((u % BELT.span) + BELT.span) % BELT.span;

/** Demo pilot: the vertical speed to want, `d` px from where it's heading (slows on arrival). */
const hopVy = (d: number) => Math.max(-75, Math.min(75, d * 2.4));
/** Demo pilot: main engine / dive to reach a vertical speed. */
function verticalControl(vy: number, want: number) {
  const err = vy - want;
  const dive = err < -12;
  return { thrust: dive ? 0 : Math.max(0, Math.min(1, err * 0.06 + LANDER.gravity / LANDER.thrust)), dive };
}

export class Game {
  state: 'title' | 'play' | 'over' = 'title';
  paused = false;
  touch = false;
  /** The title screen plays itself. */
  demo = true;

  score = 0;
  hi = loadHi();
  lives = LANDER.startLives;
  wave = 1;
  rescued = 0;
  lost = 0;
  private nextExtra = EXTRA_EVERY;

  shipX = W / 2;
  private shipDir = 1;
  private cfg: Wave = waveConfig(1);
  terrain: Terrain = makeTerrain(1, PER_WAVE);
  lanes: Lane[] = [];

  // the lander
  x = W / 2;
  y = DOCK_Y;
  vx = 0;
  vy = 0;
  fuel = LANDER.fuel;
  carrying = false;
  phase: Phase = 'docked';
  private timer = 0;
  private invuln = 0;
  private legs = 0;
  private fireCd = 0;
  private look = { thrust: 0, steer: 0, dive: 0 };
  private landedPad: Pad | null = null;
  private walker: Walker | null = null;
  private dockFrom = { x: 0, y: 0 };
  /** Demo pilot: the band it's hopping to. */
  private aiTarget: number | null = null;

  private shots: Shot[] = [];
  private bolts: Shot[] = [];
  private meteors: Meteor[] = [];
  private meteorT = 0;
  private fx = new Fx();
  private t = 0;
  private banner: { text: string; sub: string; t: number; color: string } | null = null;
  private overT = 0;
  private fuelWarned = false;

  // pre-rendered art, at the current screen resolution
  private artScale = 0;
  private sky: HTMLCanvasElement | null = null;
  private ground: HTMLCanvasElement | null = null;
  private rocks: HTMLCanvasElement[] = [];

  constructor(
    private readonly input: Input,
    private readonly sound: Sound,
  ) {
    this.newGame(true);
  }

  /* ------------------------------------------------------------ flow */

  newGame(demo: boolean) {
    this.demo = demo;
    this.state = demo ? 'title' : 'play';
    this.paused = false;
    this.score = 0;
    this.lives = LANDER.startLives;
    this.nextExtra = EXTRA_EVERY;
    this.fx.clear();
    this.startWave(1);
  }

  private startWave(n: number) {
    this.wave = n;
    this.cfg = waveConfig(n);
    const seed = this.demo ? 1000 + n + Math.floor(Math.random() * 50) : n * 7919 + Math.floor(Math.random() * 1000);
    this.terrain = makeTerrain(seed, PER_WAVE);
    this.ground = null;
    const r = rng(seed + 11);
    this.lanes = makeLanes(n, seed).map((l) => ({
      y: l.y,
      speed: l.speed,
      items: l.items.map((it) => ({
        u: it.u,
        sp: it.sp,
        r: it.r,
        rot: r() * 6.28,
        spin: (r() - 0.5) * 2,
        variant: Math.floor(r() * 6),
        alive: true,
        kind: Math.min(2, Math.floor(r() * Math.min(3, 1 + n * 0.8))),
        hatch: 0,
        cd: 0,
        phase: r() * 6.28,
      })),
    }));
    this.rescued = 0;
    this.lost = 0;
    this.carrying = false;
    this.shots.length = 0;
    this.bolts.length = 0;
    this.meteors.length = 0;
    this.meteorT = this.cfg.meteorEvery;
    this.toBay();
    if (!this.demo) this.say(`WAVE ${n}`, `RESCUE ${PER_WAVE} ASTRONAUTS`, '#5ff3f0');
  }

  private toBay() {
    this.phase = 'docked';
    this.x = this.shipX;
    this.y = DOCK_Y;
    this.vx = this.vy = 0;
    this.fuel = LANDER.fuel;
    this.legs = 0;
    this.timer = 0;
    this.walker = null;
    this.landedPad = null;
    this.fuelWarned = false;
    this.aiTarget = null;
  }

  private say(text: string, sub = '', color = '#ffffff', t = 2.2) {
    this.banner = { text, sub, t, color };
  }

  private addScore(n: number) {
    this.score += n;
    if (!this.demo && this.score >= this.nextExtra) {
      this.nextExtra += EXTRA_EVERY;
      this.lives++;
      this.sound.extraLife();
      this.fx.popup(this.x, this.y - 30, 'EXTRA LANDER', '#7cff6b', true);
    }
    if (!this.demo && this.score > this.hi) this.hi = this.score;
  }

  togglePause() {
    if (this.state === 'play') this.paused = !this.paused;
    if (this.paused) this.sound.thrust(0);
  }
  autoPause() {
    if (this.state === 'play' && !this.paused) this.togglePause();
  }

  /* ------------------------------------------------------------ update */

  update(dt: number) {
    const inp = this.input;
    this.t += dt;
    if (inp.consume('KeyP')) this.togglePause();
    if (this.paused) {
      if (inp.tapped || inp.consume('Enter')) this.paused = false;
      inp.endStep();
      return;
    }
    if (this.state === 'title') {
      if (inp.consume('Enter', 'Space') || inp.tapped) {
        inp.endStep();
        this.newGame(false);
        return;
      }
    } else if (this.state === 'over') {
      this.overT += dt;
      if (this.overT > 1.2 && (inp.consume('Enter', 'Space') || inp.tapped)) {
        inp.endStep();
        this.newGame(false);
        return;
      }
      if (this.overT > 9) this.newGame(true);
    }

    const intent: Intent =
      this.state === 'play'
        ? { steer: inp.steer, thrust: inp.thrust, dive: inp.launch, fire: inp.fire, launch: inp.launch || inp.consume('Space', 'Enter') || (this.touch && inp.tapped) }
        : this.state === 'title'
          ? this.autopilot()
          : { steer: 0, thrust: 0, dive: false, fire: false, launch: false };

    this.updateShip(dt);
    this.updateLanes(dt);
    this.updateLander(dt, intent);
    this.updateShots(dt);
    this.updateMeteors(dt);
    this.fx.update(dt, (x) => groundY(this.terrain, x));
    if (this.banner && (this.banner.t -= dt) <= 0) this.banner = null;
    inp.endStep();
  }

  private updateShip(dt: number) {
    this.shipX += this.shipDir * this.cfg.shipSpeed * dt;
    if (this.shipX > SHIP.maxX) {
      this.shipX = SHIP.maxX;
      this.shipDir = -1;
    } else if (this.shipX < SHIP.minX) {
      this.shipX = SHIP.minX;
      this.shipDir = 1;
    }
  }

  private updateLanes(dt: number) {
    const alive = this.phase === 'flying' || this.phase === 'landed';
    let boltCap = Math.min(8, 2 + this.wave);
    for (const lane of this.lanes) {
      for (const it of lane.items) {
        const jelly = it.hatch > 0.5 && it.kind === 2;
        it.u = wrap(it.u + lane.speed * it.sp * dt * (jelly ? 1.25 : 1));
        it.rot += it.spin * dt;
        it.phase += dt;
        const target = this.carrying ? 1 : 0;
        if (it.hatch !== target) {
          it.hatch = target ? Math.min(1, it.hatch + dt * 1.4) : Math.max(0, it.hatch - dt * 2);
          if (!target && it.hatch === 0) it.alive = true; // shot aliens come back as rocks
        }
        if (!it.alive || it.hatch < 1 || !alive) continue;
        // aliens drop shots straight down when the lander is somewhere below them
        it.cd -= dt;
        const x = laneX(it.u);
        if (it.cd <= 0 && it.kind !== 2 && this.y > lane.y + 20 && this.y < lane.y + 300 && Math.abs(x - this.x) < 110 && x > 0 && x < W && this.bolts.length < boltCap) {
          it.cd = this.cfg.fireEvery * (0.6 + Math.random() * 0.8);
          this.bolts.push({ x, y: lane.y + 8, vx: 0, vy: this.cfg.boltSpeed });
          boltCap--;
          this.sound.alienShot();
        }
      }
      // faster rocks catch slower ones up and bounce off them
      const bumps = resolveBumps(lane.items.filter((it) => it.alive), lane.speed);
      for (const u of bumps) {
        const x = laneX(u);
        if (x < -10 || x > W + 10) continue;
        this.fx.sparks(x, lane.y, this.carrying ? '#ff9ae8' : '#ffe9a8', 6, 110, 0.3, 1.2);
        this.fx.smoke(x, lane.y, 2, '#8a8aa0', 20, 0.6);
        this.sound.clack();
      }
    }
  }

  /**
   * Would a lander at (x, y) touch anything in the belt `t` seconds from now (lanes move
   * predictably, which is how the demo pilot plans)? `margin` widens the check.
   */
  private beltHit(x: number, y: number, t: number, margin: number) {
    for (const lane of this.lanes) {
      if (Math.abs(lane.y - y) > 44) continue;
      for (const it of lane.items) {
        if (!it.alive) continue;
        const ix = laneX(wrap(it.u + lane.speed * it.sp * t * (it.hatch > 0.5 && it.kind === 2 ? 1.25 : 1)));
        const iy = t ? lane.y : this.itemY(lane, it);
        const hr = (it.hatch > 0.5 ? (it.kind === 2 ? 17 : 10) : it.r * 0.8) + margin;
        if (Math.hypot(ix - x, iy - (y - 2)) < hr + 8 || Math.hypot(ix - x, iy - (y + 7)) < hr + 6) return true;
      }
    }
    return false;
  }

  /** Where an item is drawn (jellies bob up and down). */
  private itemY(lane: Lane, it: Item) {
    return lane.y + (it.hatch > 0 && it.kind === 2 ? Math.sin(it.phase * 2.2) * 7 * it.hatch : it.hatch > 0 ? Math.sin(it.phase * 3) * 3 * it.hatch : 0);
  }

  private updateLander(dt: number, intent: Intent) {
    this.invuln = Math.max(0, this.invuln - dt);
    this.fireCd -= dt;
    this.timer += dt;
    this.look.thrust = 0;
    this.look.steer = 0;
    this.look.dive = 0;

    switch (this.phase) {
      case 'docked':
        this.x = this.shipX;
        this.y = DOCK_Y;
        this.legs = Math.max(0, this.legs - dt * 3);
        if (this.timer > 0.6 && intent.launch) {
          this.phase = 'flying';
          this.vy = 40;
          this.vx = this.shipDir * this.cfg.shipSpeed * 0.5;
          this.timer = 0;
          this.sound.release();
          this.fx.sparks(this.x, this.y - 6, '#9fd8ff', 8, 80, 0.3, 1.2, Math.PI / 2, 0.8);
        }
        break;
      case 'docking': {
        const k = Math.min(1, this.timer / 0.7);
        const e = 1 - (1 - k) * (1 - k);
        this.x = this.dockFrom.x + (this.shipX - this.dockFrom.x) * e;
        this.y = this.dockFrom.y + (DOCK_Y - this.dockFrom.y) * e;
        this.legs = Math.max(0, this.legs - dt * 3);
        if (k >= 1) this.docked();
        break;
      }
      case 'landed':
        this.updateLanded(dt, intent);
        break;
      case 'flying':
        this.fly(dt, intent);
        break;
      case 'dead':
        if (this.timer > LANDER.respawn) this.respawn();
        break;
      case 'clear':
        this.x = this.shipX;
        this.y = DOCK_Y;
        if (this.timer > 3.2) this.startWave(this.wave + 1);
        break;
    }
    const engine = this.phase === 'flying' ? this.look.thrust : 0;
    this.sound.thrust(this.state === 'play' ? engine : 0);
  }

  private fly(dt: number, intent: Intent) {
    const hasFuel = this.fuel > 0;
    const thrust = hasFuel ? intent.thrust : 0;
    const steer = hasFuel ? intent.steer : 0;
    this.look.thrust = thrust;
    this.look.steer = steer;
    if (steer) this.vx += steer * LANDER.side * dt;
    else this.vx *= Math.exp(-LANDER.sideDrag * dt);
    this.vx = Math.max(-LANDER.maxVx, Math.min(LANDER.maxVx, this.vx));
    const dive = hasFuel && intent.dive ? 1 : 0;
    this.look.dive = dive;
    this.vy += (LANDER.gravity - thrust * LANDER.thrust + dive * LANDER.dive) * dt;
    this.vy = Math.max(-LANDER.maxRise, Math.min(LANDER.maxFall, this.vy));
    if (this.state === 'play' || this.demo) this.fuel = Math.max(0, this.fuel - ((thrust + dive * 0.5) * LANDER.burnThrust + Math.abs(steer) * LANDER.burnSide) * dt);
    if (this.state === 'play' && this.fuel < 25 && this.fuel > 0) {
      if (!this.fuelWarned) {
        this.fuelWarned = true;
        this.say('FUEL LOW', '', '#ffb347', 1.4);
      }
      this.sound.lowFuel();
    }
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    if (this.x < LANDER.halfW + 2 || this.x > W - LANDER.halfW - 2) {
      this.x = Math.max(LANDER.halfW + 2, Math.min(W - LANDER.halfW - 2, this.x));
      this.vx = 0;
    }
    if (this.y - LANDER.top < HUD_H + 4) {
      this.y = HUD_H + 4 + LANDER.top;
      this.vy = Math.max(0, this.vy);
    }
    // legs come out near the ground
    const above = groundY(this.terrain, this.x) - (this.y + LANDER.feet);
    this.legs = above < 120 || this.carrying ? Math.min(1, this.legs + dt * 3) : Math.max(0, this.legs - dt * 3);

    // exhaust
    if (thrust > 0.05) {
      if (Math.random() < thrust * 0.8) this.fx.sparks(this.x + (Math.random() - 0.5) * 4, this.y + 9, '#ffb347', 1, 120, 0.25, 1.2, Math.PI / 2, 0.25);
      if (above < 70) this.fx.dust(this.x, groundY(this.terrain, this.x), Math.random() < 0.6 ? 1 : 0, (1 - above / 70) * thrust);
    }

    // the mothership: dock if lined up with the bay, bounce off the hull if not
    const dock = dockCheck(this.x, this.y, this.shipX);
    if (dock === 'dock' && this.vy < 0) {
      this.phase = 'docking';
      this.timer = 0;
      this.dockFrom = { x: this.x, y: this.y };
      this.vx = this.vy = 0;
      this.sound.dock();
      return;
    }
    if (dock === 'hull') {
      this.y = SHIP.bottom + LANDER.top + 1;
      this.vy = 55;
      this.vx += (this.x - this.shipX) * 0.8;
      this.sound.bump();
      this.fx.sparks(this.x, this.y - LANDER.top, '#ffe9a8', 10, 140, 0.35, 1.3, Math.PI / 2, 1);
      this.fx.shake(0.15);
      if (this.state === 'play' && Math.abs(this.x - this.shipX) < SHIP.halfW) this.fx.popup(this.x, this.y + 24, 'LINE UP WITH THE BAY', '#ffb347');
    }

    // the moon
    const td = touchdown(this.terrain, this.x, this.y, this.vx, this.vy);
    if (td.kind === 'crash') return this.crash('ground');
    if (td.kind === 'land') return this.touchDown(td.pad);

    // the belt
    if (this.invuln <= 0 && this.beltHit(this.x, this.y, 0, 0)) return this.crash(this.carrying ? 'alien' : 'rock');

    // guns (only worth anything against aliens; rocks shrug them off)
    if (intent.fire && this.fireCd <= 0) {
      this.fireCd = LANDER.fireEvery;
      this.shots.push({ x: this.x, y: this.y - LANDER.top - 2, vx: 0, vy: -LANDER.bulletSpeed });
      this.sound.shoot();
    }
  }

  private touchDown(pad: Pad) {
    this.phase = 'landed';
    this.timer = 0;
    this.landedPad = pad;
    this.y = pad.y - LANDER.feet;
    this.vx = this.vy = 0;
    this.sound.land();
    this.fx.dust(this.x, pad.y, 14, 1);
    if (!this.carrying && pad.waiting > 0) {
      // the nearest astronaut runs over
      const fromLeft = this.x > (pad.x0 + pad.x1) / 2;
      this.walker = { x: fromLeft ? pad.x0 + 5 : pad.x1 - 5, y: pad.y, pad };
      pad.waiting--;
    }
  }

  private updateLanded(dt: number, intent: Intent) {
    const pad = this.landedPad!;
    this.y = pad.y - LANDER.feet;
    const w = this.walker;
    if (w) {
      const dir = Math.sign(this.x - w.x);
      w.x += dir * 34 * dt;
      if (Math.abs(this.x - w.x) < 4) {
        this.walker = null;
        this.carrying = true;
        this.fuel = Math.min(LANDER.fuel, this.fuel + LANDER.padFuel);
        this.fuelWarned = this.fuel < 25;
        this.addScore(SCORE.pickup * this.wave);
        this.sound.pickup();
        this.fx.popup(this.x, this.y - 26, `+${SCORE.pickup * this.wave}`, '#7cff6b');
        this.fx.glow(this.x, this.y - 4, '#7cff6b', 18, 0.5, 30);
        // the rocks wake up
        this.sound.morph();
        this.fx.flashScreen(0.3, '#ff4fd8');
        for (const lane of this.lanes) for (const it of lane.items) if (it.alive) this.fx.glow(laneX(it.u), lane.y, ALIEN_COLORS[it.kind]!, 26, 0.6, 20);
        if (!this.demo) this.say('ASTRONAUT ABOARD', 'THE ROCKS ARE HATCHING! FLY HOME', '#7cff6b', 2.6);
      }
      return;
    }
    if (this.timer > 0.25 && intent.thrust > 0.3 && this.fuel > 0) {
      this.phase = 'flying';
      this.vy = -30;
      this.y -= 2;
      this.timer = 0;
      this.fx.dust(this.x, pad.y, 10, 0.8);
    }
  }

  private docked() {
    const bonus = this.carrying;
    this.toBay();
    this.timer = 0;
    if (!bonus) return;
    this.carrying = false;
    this.rescued++;
    const pts = dockScore(this.fuel, SCORE.rescue * this.wave, SCORE.fuelBonus);
    this.addScore(pts);
    this.fx.popup(this.shipX, SHIP.bottom + 26, `RESCUED +${pts}`, '#7cff6b', true);
    this.fx.sparks(this.shipX, SHIP.bottom, '#7cff6b', 24, 200, 0.6, 1.4, Math.PI / 2, 1.2);
    this.bolts.length = 0;
    this.checkWave();
  }

  /** What the last crash was (for testing). */
  lastCrash = '';

  private crash(cause: string) {
    this.lastCrash = cause;
    if (this.phase === 'dead') return;
    this.phase = 'dead';
    this.timer = 0;
    this.sound.crash();
    this.fx.explosion(this.x, this.y, 2, '#ff9a3d');
    this.fx.debris(this.x, this.y, 18, ['#c9a24a', '#d8dbe8', '#8a8fa8'], 200);
    this.fx.flashScreen(0.35, '#ff9a3d');
    this.fx.shake(0.6);
    if (this.carrying) {
      this.carrying = false;
      this.lost++;
      if (!this.demo) this.fx.popup(this.x, this.y - 20, 'ASTRONAUT LOST', '#ff5a5a', true);
    }
    if (this.walker) {
      this.walker.pad.waiting++;
      this.walker = null;
    }
    if (!this.demo) this.lives--;
  }

  private respawn() {
    this.bolts.length = 0;
    if (this.lives < 0) {
      this.lives = 0;
      this.state = 'over';
      this.overT = 0;
      this.sound.gameOver();
      try {
        localStorage.setItem(HI_KEY, String(this.hi));
      } catch {
        /* private mode */
      }
      this.toBay();
      return;
    }
    this.toBay();
    this.invuln = LANDER.invuln;
    this.checkWave();
  }

  private checkWave() {
    if (this.rescued + this.lost < PER_WAVE) return;
    const bonus = this.rescued * SCORE.waveBonus * this.wave + (this.lost === 0 ? SCORE.perfect : 0);
    this.addScore(bonus);
    this.phase = 'clear';
    this.timer = 0;
    this.sound.waveClear();
    if (!this.demo) this.say(`WAVE ${this.wave} CLEAR`, `${this.rescued} RESCUED · BONUS ${bonus}${this.lost === 0 ? ' · PERFECT!' : ''}`, '#ffdd33', 3.2);
    for (let i = 0; i < 6; i++) this.fx.explosion(80 + Math.random() * 320, 180 + Math.random() * 260, 0.8, ALIEN_COLORS[i % 3]!);
  }

  private updateShots(dt: number) {
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i]!;
      s.y += s.vy * dt;
      let gone = s.y < HUD_H;
      if (!gone) {
        outer: for (const lane of this.lanes) {
          if (Math.abs(lane.y - s.y) > 26) continue;
          for (const it of lane.items) {
            if (!it.alive) continue;
            const ix = laneX(it.u);
            const iy = this.itemY(lane, it);
            if (Math.hypot(ix - s.x, iy - s.y) > (it.hatch > 0.5 ? 14 : it.r)) continue;
            gone = true;
            if (it.hatch > 0.5) {
              it.alive = false;
              const pts = SCORE.alien[it.kind]! * this.wave;
              this.addScore(pts);
              this.sound.alienHit(it.kind);
              this.fx.explosion(ix, iy, 1, ALIEN_COLORS[it.kind]!);
              this.fx.popup(ix, iy - 14, `${pts}`, ALIEN_COLORS[it.kind]!);
            } else {
              this.sound.ricochet();
              this.fx.sparks(s.x, s.y, '#ffe9a8', 5, 120, 0.25, 1.1, Math.PI / 2, 0.9);
            }
            break outer;
          }
        }
        for (const m of this.meteors) {
          if (!gone && m.warn <= 0 && Math.hypot(m.x - s.x, m.y - s.y) < m.r + 4) {
            gone = true;
            m.y = H + 100;
            this.addScore(100);
            this.fx.explosion(m.x, m.y, 0.8, '#ff9a3d');
          }
        }
      }
      if (gone) this.shots.splice(i, 1);
    }
    const flying = this.phase === 'flying' || this.phase === 'landed';
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i]!;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      let gone = b.y > H || b.x < -10 || b.x > W + 10 || b.y > groundY(this.terrain, b.x);
      if (b.y > groundY(this.terrain, b.x)) this.fx.sparks(b.x, b.y, '#ff4fd8', 4, 60, 0.3);
      if (!gone && flying && this.invuln <= 0 && Math.abs(b.x - this.x) < LANDER.halfW && b.y > this.y - LANDER.top && b.y < this.y + LANDER.feet) {
        gone = true;
        this.crash('shot');
      }
      if (gone) this.bolts.splice(i, 1);
    }
  }

  private updateMeteors(dt: number) {
    // meteor showers on the way down, from wave 2
    if (this.cfg.meteorEvery && this.phase === 'flying' && !this.carrying && (this.meteorT -= dt) <= 0) {
      this.meteorT = this.cfg.meteorEvery * (0.7 + Math.random() * 0.6);
      // never straight down on top of the lander
      let x = 30 + Math.random() * (W - 60);
      if (Math.abs(x - this.x) < 80) x = this.x + (x < this.x ? -1 : 1) * (80 + Math.random() * 60);
      if (x < 20 || x > W - 20) x = this.x + (x < 20 ? 1 : -1) * (100 + Math.random() * 60);
      this.meteors.push({ x, y: HUD_H + 4, vx: (Math.random() - 0.5) * 80, vy: 190 + this.wave * 12, r: 7 + Math.random() * 4, warn: 0.9 });
    }
    for (let i = this.meteors.length - 1; i >= 0; i--) {
      const m = this.meteors[i]!;
      if (m.warn > 0) {
        m.warn -= dt;
        if (this.state === 'play') this.sound.meteorWarn();
        continue;
      }
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (Math.random() < 0.8) this.fx.sparks(m.x, m.y, '#ff9a3d', 1, 40, 0.4, 2, -Math.PI / 2, 0.4);
      const g = groundY(this.terrain, m.x);
      if (m.y > g) {
        this.fx.explosion(m.x, g, 0.7, '#ff9a3d');
        this.fx.dust(m.x, g, 10, 1);
        if (this.state === 'play') this.sound.meteorHit();
        this.meteors.splice(i, 1);
        continue;
      }
      if (m.y > H + 50) {
        this.meteors.splice(i, 1);
        continue;
      }
      if ((this.phase === 'flying' || this.phase === 'landed') && this.invuln <= 0 && Math.hypot(m.x - this.x, m.y - this.y) < m.r + 10) {
        this.meteors.splice(i, 1);
        this.crash('meteor');
      }
    }
  }

  /* ------------------------------------------------------------ the demo pilot */

  /** Rehearse a hop to the band at `target` (same physics, same control) against where everything will be. */
  private hopClear(target: number) {
    const dt = 1 / 30;
    let { x, y, vx, vy } = this;
    for (let t = dt; t < 3; t += dt) {
      const c = verticalControl(vy, hopVy(target - y));
      vy = Math.max(-LANDER.maxRise, Math.min(LANDER.maxFall, vy + (LANDER.gravity - c.thrust * LANDER.thrust + (c.dive ? LANDER.dive : 0)) * dt));
      vx *= Math.exp(-LANDER.sideDrag * dt);
      x += vx * dt;
      y += vy * dt;
      if (this.beltHit(x, y, t, 4)) return false;
      if (Math.abs(y - target) < 5) return true;
    }
    return false;
  }

  private autopilot(): Intent {
    const out: Intent = { steer: 0, thrust: 0, dive: false, fire: false, launch: false };
    if (this.phase === 'docked') {
      out.launch = this.timer > 1.2;
      return out;
    }
    if (this.phase === 'landed') {
      out.thrust = this.walker ? 0 : 1;
      return out;
    }
    if (this.phase !== 'flying') return out;
    const up = this.carrying;
    out.fire = up;
    // where to: a pad with someone waiting, or the mothership's bay
    // the bay, allowing for where the ship will be by the time we get up there
    let tx = this.shipX + this.shipDir * this.cfg.shipSpeed * Math.max(0, Math.min(1.2, (this.y - DOCK_Y) / 60));
    if (tx > SHIP.maxX) tx = 2 * SHIP.maxX - tx; // it turns round at the ends of its run
    if (tx < SHIP.minX) tx = 2 * SHIP.minX - tx;
    if (!up) {
      const pad = this.terrain.pads.find((p) => p.waiting > 0) ?? this.terrain.pads[1]!;
      tx = (pad.x0 + pad.x1) / 2;
    }
    const dir = up ? -1 : 1;
    const half = BELT.rowGap / 2;
    // the clear bands between lanes, top to bottom: the pilot hops from one to the next
    const bands = [...this.lanes.map((l) => l.y - half), this.lanes[this.lanes.length - 1]!.y + half];
    const top = bands[0]!;
    const bottom = bands[bands.length - 1]!;
    let wantVy: number;
    let maxVx = 110;
    if (this.aiTarget !== null && Math.abs(this.y - this.aiTarget) > 5) {
      // mid-hop: straight on, no steering
      wantVy = hopVy(this.aiTarget - this.y);
      maxVx = 0;
    } else if (this.y >= top - 6 && this.y <= bottom + 6) {
      this.aiTarget = null;
      let i = 0;
      bands.forEach((b, k) => Math.abs(b - this.y) < Math.abs(bands[i]! - this.y) && (i = k));
      const next = bands[i + dir];
      if (next === undefined) wantVy = dir * 55; // last band: out of the belt
      else if (this.hopClear(next)) {
        this.aiTarget = next;
        wantVy = hopVy(next - this.y);
        maxVx = 0;
      } else {
        wantVy = hopVy(bands[i]! - this.y);
        maxVx = 35; // wait for a gap, edging towards where we're going
      }
    } else if (!up && this.y < top) wantVy = hopVy(top - this.y);
    else if (up && this.y > bottom) {
      wantVy = hopVy(bottom - this.y);
      if (this.y > SURFACE.peakY - 20) maxVx = 0; // clear the hills before heading over
    }
    else if (!up) {
      // below the belt: line up over the pad, then come down gently
      const g = groundY(this.terrain, this.x) - (this.y + LANDER.feet);
      let clear = g;
      for (let k = 0; k <= 8; k++) clear = Math.min(clear, groundY(this.terrain, this.x + ((tx - this.x) * k) / 8) - (this.y + LANDER.feet));
      wantVy = Math.abs(tx - this.x) > 8 ? (clear > 45 ? 35 : -25) : Math.min(70, 22 + g * 0.5);
      if (Math.abs(tx - this.x) > 8 && clear < 30) maxVx = 0; // climb before crossing a ridge
    } else {
      // above the belt: line up under the bay, then rise into it
      wantVy = Math.abs(this.x - tx) > 6 && this.y > SHIP.bottom + 30 ? hopVy(SHIP.bottom + 50 - this.y) : -60;
    }
    let wantVx = Math.max(-maxVx, Math.min(maxVx, (tx - this.x) * 2.2));
    // sidestep shots that are about to hit
    for (const b of this.bolts) {
      if (b.vy <= 0 || b.y > this.y) continue;
      const tb = (this.y - b.y) / b.vy;
      const bx = b.x + b.vx * tb;
      if (tb < 0.7 && Math.abs(bx - this.x) < 18) wantVx = bx > this.x ? -110 : 110;
    }
    out.steer = Math.max(-1, Math.min(1, (wantVx - this.vx) / 40));
    if (Math.abs(out.steer) < 0.1) out.steer = 0;
    const c = verticalControl(this.vy, wantVy);
    out.thrust = c.thrust;
    out.dive = c.dive;
    return out;
  }

  /* ------------------------------------------------------------ drawing */

  private prepareArt(scale: number) {
    if (scale !== this.artScale) {
      this.artScale = scale;
      this.sky = paintSky(scale);
      this.rocks = paintRocks(scale);
      this.ground = null;
    }
    if (!this.ground) this.ground = paintTerrain(this.terrain, scale, this.wave);
  }

  draw(ctx: CanvasRenderingContext2D, scale: number) {
    this.prepareArt(scale);
    const t = this.t;
    const shake = this.fx.offset();
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.drawImage(this.sky!, 0, 0, W, H);
    ctx.setTransform(scale, 0, 0, scale, shake.x * scale, shake.y * scale);
    // twinkle
    for (let i = 0; i < 12; i++) {
      const x = (i * 97.3 + 13) % W;
      const y = (i * 151.7 + 41) % 540;
      const a = 0.5 + 0.5 * Math.sin(t * (1.5 + i * 0.3) + i);
      ctx.fillStyle = `rgba(255,255,255,${0.5 * a})`;
      ctx.fillRect(x, y, 1.5, 1.5);
    }

    ctx.drawImage(this.ground!, 0, 0, W, H);
    const target = this.carrying ? null : this.terrain.pads.find((p) => p.waiting > 0);
    for (const p of this.terrain.pads) {
      drawPad(ctx, p, t, p === target);
      // astronauts waiting: they wave when the lander is near
      const near = this.phase === 'flying' && Math.abs(this.x - (p.x0 + p.x1) / 2) < 120 && this.y > 450;
      for (let i = 0; i < p.waiting; i++) {
        const left = i % 2 === 0;
        const x = left ? p.x0 + 5 + Math.floor(i / 2) * 7 : p.x1 - 5 - Math.floor(i / 2) * 7;
        const hop = near ? Math.max(0, Math.sin(t * 8 + i)) * 2 : 0;
        drawAstronaut(ctx, x, p.y - 1 - hop, near || Math.sin(t * 0.8 + i * 2) > 0.6 ? 1 : 0, t + i, left ? 1 : -1);
      }
    }
    if (this.walker) drawAstronaut(ctx, this.walker.x, this.walker.y - 1, 2, t, Math.sign(this.x - this.walker.x) || 1);

    this.fx.drawBack(ctx);

    // the belt
    for (const lane of this.lanes) {
      for (const it of lane.items) {
        if (!it.alive) continue;
        const x = laneX(it.u);
        const y = this.itemY(lane, it);
        if (x < -30 || x > W + 30) continue;
        if (it.hatch < 1) drawRock(ctx, this.rocks, it.variant, x, y, it.r, it.rot, 1 - it.hatch);
        if (it.hatch > 0) {
          if (it.hatch < 1) drawGlow(ctx, ALIEN_COLORS[it.kind]!, x, y, 26 * it.hatch, (1 - it.hatch) * 0.8);
          drawAlien(ctx, it.kind, x, y, 13 * (0.4 + 0.6 * it.hatch), t + it.phase, it.hatch);
          // about to fire: a warning glow
          if (it.hatch === 1 && it.kind !== 2 && it.cd < 0.35 && it.cd > 0) drawGlow(ctx, '#ffffff', x, y + 6, 10, (0.35 - it.cd) * 2);
        }
      }
    }

    // meteors and their warnings
    for (const m of this.meteors) {
      if (m.warn > 0) {
        if (Math.sin(t * 24) > 0) {
          ctx.fillStyle = '#ff9a3d';
          ctx.beginPath();
          ctx.moveTo(m.x - 7, HUD_H + 6);
          ctx.lineTo(m.x + 7, HUD_H + 6);
          ctx.lineTo(m.x, HUD_H + 15);
          ctx.fill();
        }
        continue;
      }
      drawGlow(ctx, '#ff9a3d', m.x, m.y, m.r * 3, 0.5);
      drawRock(ctx, this.rocks, 2, m.x, m.y, m.r, t * 4);
    }

    // mothership
    const aligned = Math.abs(this.x - this.shipX) <= DOCK_TOLERANCE;
    drawMothership(ctx, this.shipX, t, aligned, this.phase === 'docking' ? 1 : 0);

    // shots
    ctx.globalCompositeOperation = 'lighter';
    for (const s of this.shots) {
      ctx.fillStyle = '#9ff8ff';
      ctx.fillRect(s.x - 1, s.y - 6, 2, 10);
      drawGlow(ctx, '#5ff3f0', s.x, s.y - 1, 6, 0.5);
    }
    for (const b of this.bolts) {
      drawGlow(ctx, '#ff4fd8', b.x, b.y, 9, 0.6);
      ctx.fillStyle = '#ffd8f6';
      ctx.beginPath();
      ctx.arc(b.x, b.y, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';

    // lander
    if (this.phase !== 'dead') {
      const blink = this.invuln > 0 && Math.sin(t * 30) > 0 ? 0.35 : 1;
      drawLander(ctx, this.x, this.y, { thrust: this.look.thrust, steer: this.look.steer, dive: this.look.dive, legs: this.legs, carrying: this.carrying, alpha: blink }, t);
      if (this.phase === 'flying') this.drawGauges(ctx);
    }

    this.fx.draw(ctx);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    this.fx.drawFlash(ctx, W, H);
    this.drawHud(ctx);
    this.drawOverlay(ctx);
  }

  /** Near the ground, a speed readout beside the lander: green = safe to land. */
  private drawGauges(ctx: CanvasRenderingContext2D) {
    const above = groundY(this.terrain, this.x) - (this.y + LANDER.feet);
    if (this.carrying || above > 140 || this.vy < -5) return;
    const safe = this.vy <= LANDER.landVy && Math.abs(this.vx) <= LANDER.landVx;
    const col = safe ? '#7cff6b' : '#ff5a5a';
    const x = this.x + 20;
    const y = this.y - 10;
    const h = 22;
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(x - 1, y - 1, 6, h + 2);
    const f = Math.min(1, this.vy / (LANDER.landVy * 2));
    ctx.fillStyle = col;
    ctx.fillRect(x, y + h * (1 - f), 4, h * f);
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.fillRect(x - 2, y + h / 2, 8, 1);
  }

  private drawHud(ctx: CanvasRenderingContext2D) {
    ctx.fillStyle = 'rgba(3,4,14,0.78)';
    ctx.fillRect(0, 0, W, HUD_H);
    ctx.fillStyle = 'rgba(95,243,240,0.25)';
    ctx.fillRect(0, HUD_H - 1, W, 1);
    ctx.textBaseline = 'middle';
    ctx.font = `700 9px ${FONT}`;
    ctx.fillStyle = '#8a92b8';
    ctx.textAlign = 'left';
    // (the Library button sits at the left end of the bar)
    ctx.fillText('SCORE', 100, 10);
    ctx.fillText('HI', 182, 10);
    ctx.textAlign = 'right';
    ctx.fillText(`WAVE ${this.wave}`, W - 10, 10);
    ctx.font = `800 13px ${FONT}`;
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.fillText(String(this.score).padStart(6, '0'), 100, 24);
    ctx.fillStyle = '#ffdd33';
    ctx.fillText(String(this.hi).padStart(6, '0'), 182, 24);
    // astronauts this wave: rescued, lost, still out there
    for (let i = 0; i < PER_WAVE; i++) {
      const x = 266 + i * 12;
      const col = i < this.rescued ? '#7cff6b' : i < this.rescued + this.lost ? '#ff5a5a' : '#59607e';
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(x, 13, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(x - 2.6, 17, 5.2, 7);
    }
    // spare landers
    for (let i = 0; i < Math.min(5, this.lives); i++) {
      const x = W - 14 - i * 14;
      ctx.fillStyle = '#c9a24a';
      ctx.fillRect(x - 4, 24, 8, 3);
      ctx.fillStyle = '#d8dbe8';
      ctx.fillRect(x - 3, 19, 6, 5);
    }
    // fuel
    const fx = 344;
    const fw = 58;
    ctx.font = `700 8px ${FONT}`;
    ctx.fillStyle = '#8a92b8';
    ctx.textAlign = 'left';
    ctx.fillText('FUEL', fx, 10);
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    ctx.fillRect(fx, 18, fw, 7);
    const f = this.fuel / LANDER.fuel;
    const low = f < 0.25;
    ctx.fillStyle = low ? (Math.sin(this.t * 10) > 0 ? '#ff5a5a' : '#7a2a2a') : f < 0.5 ? '#ffb347' : '#5ff3f0';
    ctx.fillRect(fx, 18, fw * f, 7);
  }

  private drawOverlay(ctx: CanvasRenderingContext2D) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const text = (s: string, x: number, y: number, size: number, color: string, weight = 800) => {
      ctx.font = `${weight} ${size}px ${FONT}`;
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(0,0,0,0.75)';
      ctx.strokeText(s, x, y);
      ctx.fillStyle = color;
      ctx.fillText(s, x, y);
    };
    if (this.banner && this.state === 'play') {
      const a = Math.min(1, this.banner.t * 3);
      ctx.globalAlpha = a;
      text(this.banner.text, W / 2, 214, 20, this.banner.color);
      if (this.banner.sub) text(this.banner.sub, W / 2, 238, 10, '#d8dbe8', 700);
      ctx.globalAlpha = 1;
    }
    if (this.state === 'play' && this.phase === 'docked' && this.timer > 0.6 && !this.paused) {
      if (Math.sin(this.t * 5) > -0.3) text(this.touch ? 'PULL THE STICK DOWN TO LAUNCH' : 'PRESS ↓ OR SPACE TO LAUNCH', W / 2, SHIP.bottom + 44, 10, '#5ff3f0', 700);
    }
    if (this.state === 'title') {
      ctx.fillStyle = 'rgba(3,4,14,0.55)';
      ctx.fillRect(40, 228, W - 80, 150);
      const grad = ctx.createLinearGradient(0, 240, 0, 280);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(1, '#9fb4ff');
      text('MOON RESCUE', W / 2, 262, 34, '#e8ecff', 900);
      ctx.font = `900 34px ${FONT}`;
      ctx.fillStyle = grad;
      ctx.fillText('MOON RESCUE', W / 2, 262);
      text('Dodge the rocks · land on a pad · pick up an astronaut', W / 2, 298, 9, '#d8dbe8', 600);
      text('Fly home through the aliens and dock with the mothership', W / 2, 314, 9, '#d8dbe8', 600);
      if (Math.sin(this.t * 4) > -0.2) text(this.touch ? 'TAP TO START' : 'PRESS ENTER TO START', W / 2, 350, 13, '#5ff3f0');
    }
    if (this.state === 'over') {
      ctx.fillStyle = 'rgba(3,4,14,0.6)';
      ctx.fillRect(0, 240, W, 130);
      text('GAME OVER', W / 2, 278, 30, '#ff5a5a', 900);
      text(`SCORE ${this.score}${this.score >= this.hi && this.score > 0 ? ' · NEW HIGH SCORE!' : ''}`, W / 2, 314, 12, '#ffdd33');
      if (this.overT > 1.2) text(this.touch ? 'TAP TO PLAY AGAIN' : 'PRESS ENTER TO PLAY AGAIN', W / 2, 344, 11, '#5ff3f0');
    }
    if (this.paused) {
      ctx.fillStyle = 'rgba(3,4,14,0.6)';
      ctx.fillRect(0, 0, W, H);
      text('PAUSED', W / 2, H / 2 - 10, 28, '#ffffff', 900);
      text(this.touch ? 'TAP TO CARRY ON' : 'P TO CARRY ON', W / 2, H / 2 + 24, 11, '#5ff3f0');
    }
    if (this.state === 'play' && this.phase === 'flying' && this.fuel <= 0) text('OUT OF FUEL', W / 2, 200, 16, rgba('#ff5a5a', 0.9));
  }
}
