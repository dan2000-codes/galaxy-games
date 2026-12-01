import * as THREE from 'three';
import { Mission } from './Mission';
import { DroneWaves } from './DroneWaves';
import type { Play } from '../Play';
import type { Bullet } from '../entities/Bullet';
import { Robot } from '../entities/Robot';
import { overlaps } from '../core/Collision';
import { Sound } from '../core/Sound';
import { between, clamp, pickRandom } from '../core/Util';
import { Colors, Tuning, VIEW_H, VIEW_W } from '../Tuning';

const T = Tuning.swoop;

type Mode = 'formation' | 'diving' | 'returning';

interface Swooper {
  robot: Robot;
  mode: Mode;
  curve: THREE.QuadraticBezierCurve | null;
  t: number; // 0 → 1 along the dive curve
  fired: boolean;
}

/**
 * Mission 2. A swaying formation of robots sends a few at a time diving at the player
 * along curved paths; divers fly off the bottom, come back in from the top and rejoin.
 * Meanwhile beam drones, each with three guard ships, hunt the player and fire a
 * telegraphed vertical beam. When they're destroyed, the commander drops a second wave
 * (see DroneWaves.ts).
 */
export class SwoopSquadron extends Mission {
  readonly title = 'SWOOP SQUADRON';

  private swoopers: Swooper[] = [];
  private drones: DroneWaves;
  private time = 0;
  private diveTimer = T.diveInterval;
  private flipTimer = 0;

  constructor(play: Play) {
    super(play);

    for (let row = 0; row < T.rows; row++) {
      for (let col = 0; col < T.cols; col++) {
        const robot = new Robot(Colors.swoopRows[row] ?? 0xffffff, T.points[row] ?? 30, col, row);
        robot.x = this.slotX(col);
        robot.y = this.slotY(row);
        this.swoopers.push({ robot, mode: 'formation', curve: null, t: 0, fired: false });
        play.scene.add(robot.obj);
      }
    }

    this.drones = new DroneWaves(play);
  }

  /** Formation slots sway side to side over time. */
  private slotX(col: number) {
    const left = (VIEW_W - (T.cols - 1) * T.spacingX) / 2;
    return left + col * T.spacingX + Math.sin(this.time * T.swaySpeed) * T.swayAmp;
  }

  private slotY(row: number) {
    return T.top - row * T.spacingY;
  }

  update(dt: number) {
    this.time += dt;
    const player = this.play.player;

    this.flipTimer -= dt;
    const flip = this.flipTimer <= 0;
    if (flip) this.flipTimer = 0.35;

    for (const s of this.swoopers) {
      const r = s.robot;
      if (flip) r.flip();
      if (s.mode === 'formation') {
        r.x = this.slotX(r.col);
        r.y = this.slotY(r.row);
      } else if (s.mode === 'diving') {
        this.updateDive(s, dt);
      } else {
        this.updateReturn(s, dt);
      }

      // A diving robot that rams the player takes the ship with it.
      if (s.mode === 'diving' && r.alive && this.canHitPlayer() && overlaps(r, player)) {
        r.alive = false;
        this.play.explode(r.x, r.y, r.color);
        this.play.killPlayer();
      }
    }

    this.diveTimer -= dt;
    if (this.diveTimer <= 0) {
      this.diveTimer = (T.diveInterval / this.play.speedMul) * between(0.6, 1.4);
      this.startDive();
    }

    this.drones.update(dt, this.canHitPlayer());

    this.swoopers = this.swoopers.filter((s) => {
      if (!s.robot.alive) s.robot.obj.removeFromParent();
      return s.robot.alive;
    });
  }

  private canHitPlayer() {
    return this.play.playerActive && this.play.player.invincible <= 0;
  }

  private startDive() {
    const diving = this.swoopers.filter((s) => s.mode !== 'formation').length;
    if (diving >= T.maxDivers + this.play.rank - 1) return;
    const s = pickRandom(this.swoopers.filter((x) => x.mode === 'formation'));
    if (!s) return;

    // A quadratic Bézier curve: start at the robot, bend toward a point just below
    // the player (so the curve swings close past them), and exit off the bottom.
    const r = s.robot;
    const p = this.play.player;
    const exitX = clamp(VIEW_W - r.x + between(-30, 30), 10, VIEW_W - 10);
    s.curve = new THREE.QuadraticBezierCurve(
      new THREE.Vector2(r.x, r.y),
      new THREE.Vector2(p.x, p.y - 50),
      new THREE.Vector2(exitX, -20),
    );
    s.mode = 'diving';
    s.t = 0;
    s.fired = false;
    Sound.dive();
  }

  private updateDive(s: Swooper, dt: number) {
    const r = s.robot;
    s.t += (dt * this.play.speedMul) / T.diveTime;
    const point = s.curve!.getPoint(Math.min(1, s.t));
    r.x = point.x;
    r.y = point.y;

    // One aimed shot partway down.
    if (!s.fired && s.t > 0.25) {
      s.fired = true;
      const player = this.play.player;
      const dir = new THREE.Vector2(player.x, player.y).sub(new THREE.Vector2(r.x, r.y)).normalize();
      if (dir.y < 0 && this.play.enemyBulletCount < T.maxBullets + this.play.rank - 1) {
        this.play.spawnEnemyBullet(r.x, r.y - 6, dir.x, dir.y);
      }
    }

    // Off the bottom: reappear above the top and fly back to the slot.
    if (s.t >= 1) {
      s.mode = 'returning';
      r.x = this.slotX(r.col);
      r.y = VIEW_H + 12;
    }
  }

  private updateReturn(s: Swooper, dt: number) {
    const r = s.robot;
    const dx = this.slotX(r.col) - r.x;
    const dy = this.slotY(r.row) - r.y;
    const dist = Math.hypot(dx, dy);
    const step = T.returnSpeed * dt;
    if (dist <= step) {
      s.mode = 'formation';
    } else {
      r.x += (dx / dist) * step;
      r.y += (dy / dist) * step;
    }
  }

  hitByPlayerShot(shot: Bullet): boolean {
    for (const s of this.swoopers) {
      const r = s.robot;
      if (r.alive && overlaps(shot, r)) {
        r.alive = false;
        this.play.addScore(s.mode === 'formation' ? r.points : r.points * 2);
        this.play.explode(r.x, r.y, r.color);
        Sound.hit();
        return true;
      }
    }
    return this.drones.hitByPlayerShot(shot);
  }

  isComplete(): boolean {
    return this.swoopers.every((s) => !s.robot.alive) && this.drones.isDone();
  }

  dispose() {
    for (const s of this.swoopers) s.robot.obj.removeFromParent();
    this.drones.dispose();
  }
}
