import { Mission } from './Mission';
import type { Play } from '../Play';
import type { Bullet } from '../entities/Bullet';
import { Robot } from '../entities/Robot';
import { Ufo } from '../entities/Ufo';
import { Barrier } from '../entities/Barrier';
import { overlaps } from '../core/Collision';
import { sweep } from '../core/Entity';
import { Sound } from '../core/Sound';
import { between } from '../core/Util';
import { Colors, Tuning, VIEW_W } from '../Tuning';

const T = Tuning.wall;
const U = Tuning.ufo;

/**
 * Mission 1. The commander saucer flies across the top and drops the robots into formation.
 * Then the grid marches side to side, stepping down at each edge, speeding up as robots die.
 * The commander returns now and then; shooting it is worth a 500 bonus.
 * A flickering arc barrier soaks up enemy shots (the player's shots pass straight through).
 */
export class WallDefense extends Mission {
  readonly title = 'WALL DEFENSE';

  private robots: Robot[] = [];
  private barrier: Barrier;
  private ufo: Ufo | null = null;
  private deploying = true;
  private undeployed: number[] = []; // columns the commander hasn't dropped yet
  private total = 1; // robots deployed, for the speed-up calculation
  private dir = 1;
  private stepTimer = 0;
  private stepCount = 0;
  private fireTimer = T.fireInterval;
  private ufoTimer = between(U.minDelay, U.maxDelay);

  constructor(play: Play) {
    super(play);
    this.barrier = new Barrier(play.scene);
    for (let col = 0; col < T.cols; col++) this.undeployed.push(col);
    this.ufo = this.launchUfo(1, U.deploySpeed);
  }

  private slotX(col: number) {
    return (VIEW_W - (T.cols - 1) * T.spacingX) / 2 + col * T.spacingX;
  }

  private slotY(row: number) {
    return T.top - row * T.spacingY;
  }

  private launchUfo(dir: number, speed: number): Ufo {
    const ufo = new Ufo(dir, speed);
    this.play.scene.add(ufo.obj);
    return ufo;
  }

  update(dt: number) {
    this.updateUfo(dt);
    this.barrier.update(dt);
    for (const r of this.robots) r.update(dt);

    if (this.deploying) {
      this.updateDeploy();
    } else {
      this.stepTimer -= dt;
      if (this.stepTimer <= 0) {
        this.march();
        this.stepTimer = this.stepInterval();
      }
      this.fireTimer -= dt;
      if (this.fireTimer <= 0) {
        this.fireTimer = (T.fireInterval / this.play.speedMul) * (0.5 + Math.random());
        this.fire();
      }
    }

    this.robots = sweep(this.robots);
  }

  private updateUfo(dt: number) {
    if (this.ufo) {
      this.ufo.update(dt);
      if (!this.ufo.alive) {
        this.ufo.obj.removeFromParent();
        this.ufo = null;
      }
    } else if (!this.deploying) {
      this.ufoTimer -= dt;
      if (this.ufoTimer <= 0) {
        this.ufoTimer = between(U.minDelay, U.maxDelay);
        this.ufo = this.launchUfo(Math.random() < 0.5 ? 1 : -1, U.speed * this.play.speedMul);
      }
    }
  }

  /** As the commander passes over each column, it drops that column's robots into their slots. */
  private updateDeploy() {
    const ufo = this.ufo;
    if (ufo) {
      this.undeployed = this.undeployed.filter((col) => {
        if (ufo.x < this.slotX(col)) return true; // not there yet
        for (let row = 0; row < T.rows; row++) {
          const robot = new Robot(Colors.robotRows[row] ?? 0xffffff, T.points[row] ?? 10, col, row);
          robot.x = ufo.x;
          robot.y = ufo.y - 4;
          robot.flyTo(this.slotX(col), this.slotY(row), 0.4 + row * 0.12);
          this.robots.push(robot);
          this.play.scene.add(robot.obj);
        }
        Sound.deploy();
        return false;
      });
    } else {
      this.undeployed = []; // commander shot down: no more robots are coming
    }

    if (this.undeployed.length === 0 && this.robots.every((r) => !r.flying)) {
      this.deploying = false;
      this.total = Math.max(1, this.robots.length);
      this.stepTimer = 0.4;
    }
  }

  /** Put the surviving robots back in their starting slots at the top. */
  private resetFormation() {
    for (const r of this.robots) {
      r.x = this.slotX(r.col);
      r.y = this.slotY(r.row);
    }
    this.dir = 1;
    this.stepTimer = 0.5;
  }

  /** Fewer robots means a shorter wait between steps, so the march speeds up. */
  private stepInterval(): number {
    const fraction = this.robots.length / this.total;
    return Math.max(T.minStep, T.stepTime * fraction) / this.play.speedMul;
  }

  private march() {
    if (this.robots.length === 0) return;

    let minX = Infinity;
    let maxX = -Infinity;
    for (const r of this.robots) {
      minX = Math.min(minX, r.x - r.w / 2);
      maxX = Math.max(maxX, r.x + r.w / 2);
    }

    const dx = T.stepX * this.dir;
    if (minX + dx < 4 || maxX + dx > VIEW_W - 4) {
      for (const r of this.robots) r.y -= T.stepDown;
      this.dir = -this.dir;
    } else {
      for (const r of this.robots) r.x += dx;
    }

    for (const r of this.robots) r.flip();
    Sound.march(this.stepCount++);

    // Robots reached the barrier line: the player loses a ship and the wall starts over.
    if (this.robots.some((r) => r.y - r.h / 2 <= T.landLine)) {
      this.play.killPlayer(true);
      this.resetFormation();
    }
  }

  private fire() {
    if (this.robots.length === 0) return;
    if (this.play.enemyBulletCount >= T.maxBullets + this.play.rank - 1) return;

    // Half the time, shoot from the column closest to the player.
    const player = this.play.player;
    const pick =
      Math.random() < 0.5
        ? this.robots.reduce((a, b) => (Math.abs(b.x - player.x) < Math.abs(a.x - player.x) ? b : a))
        : this.robots[Math.floor(Math.random() * this.robots.length)];
    if (!pick) return;

    // Only the lowest robot in a column fires, so shots don't pass through other robots.
    const shooter = this.robots
      .filter((r) => Math.abs(r.x - pick.x) < 1)
      .reduce((a, b) => (b.y < a.y ? b : a));

    this.play.spawnEnemyBullet(shooter.x, shooter.y - 7);
  }

  hitByPlayerShot(shot: Bullet): boolean {
    const ufo = this.ufo;
    if (ufo?.alive && overlaps(shot, ufo)) {
      ufo.alive = false;
      this.play.addScore(U.points);
      this.play.popup(ufo.x, ufo.y, String(U.points));
      this.play.explode(ufo.x, ufo.y, Colors.ufo, 20);
      Sound.bonus();
      return true;
    }

    for (const r of this.robots) {
      if (r.alive && overlaps(shot, r)) {
        r.alive = false;
        this.play.addScore(r.points);
        this.play.explode(r.x, r.y, r.color);
        Sound.hit();
        return true;
      }
    }
    return false;
  }

  override blocksEnemyBullet(bullet: Bullet): boolean {
    return this.barrier.absorbs(bullet);
  }

  isComplete(): boolean {
    return !this.deploying && this.robots.every((r) => !r.alive);
  }

  dispose() {
    for (const r of this.robots) r.obj.removeFromParent();
    this.ufo?.obj.removeFromParent();
    this.barrier.dispose();
  }
}
