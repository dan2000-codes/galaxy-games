import type { Play } from '../Play';
import type { Bullet } from '../entities/Bullet';
import { BeamDrone } from '../entities/BeamDrone';
import { GuardShip } from '../entities/GuardShip';
import { Ufo } from '../entities/Ufo';
import { overlaps } from '../core/Collision';
import { Sound } from '../core/Sound';
import { Colors, Tuning, VIEW_W } from '../Tuning';

const D = Tuning.drones;
const G = Tuning.guards;
const U = Tuning.ufo;

interface DropPoint {
  x: number;
  aimOffset: number;
}

/**
 * The beam-drone half of mission 2, kept separate from the swooping robots.
 * A few seconds in, the commander flies across the top and drops wave 1. When that wave
 * is destroyed, it comes back with wave 2. Every drone has three guard ships flying escort.
 */
export class DroneWaves {
  private drones: BeamDrone[] = [];
  private guards: GuardShip[] = [];
  private ufo: Ufo | null = null;
  private dropPoints: DropPoint[] = []; // where the commander still has to drop a drone
  private readonly waveSizes: number[];
  private wave = 0; // waves launched so far
  private waveTimer = D.firstWaveDelay;

  constructor(private readonly play: Play) {
    const firstWave = D.count + Math.min(2, (play.rank - 1) * D.extraPerRank);
    this.waveSizes = [firstWave, D.secondWave].filter((n) => n > 0);
  }

  /** Evenly spaced x positions across the screen. */
  private spreadX(i: number, count: number) {
    return (VIEW_W * (i + 1)) / (count + 1);
  }

  /** Each drone aims a little to one side of the player so they don't stack up. */
  private aimOffset(i: number, count: number) {
    return (i - (count - 1) / 2) * D.spacing;
  }

  private addDrone(x: number, y: number, aimOffset: number, startY = y) {
    const drone = new BeamDrone(x, y, D.hp + this.play.rank - 1, aimOffset, startY);
    this.drones.push(drone);
    this.play.scene.add(drone.obj);
    for (const o of G.offsets) {
      const guard = new GuardShip(drone, o.x, o.y);
      this.guards.push(guard);
      this.play.scene.add(guard.obj);
    }
  }

  update(dt: number, canHitPlayer: boolean) {
    const play = this.play;
    const player = play.player;

    for (const d of this.drones) {
      d.update(dt, player.x);
      if (canHitPlayer && d.beamHits(player)) play.killPlayer();
    }

    for (const g of this.guards) {
      if (g.diving) {
        g.update(dt);
      } else if (!g.leader.alive) {
        g.breakAway(player.x, player.y, G.diveSpeed * play.speedMul);
      } else if (g.escort(dt) && play.enemyBulletCount < Tuning.swoop.maxBullets + play.rank - 1) {
        play.spawnEnemyBullet(g.x, g.y - 4);
      }
      if (g.diving && g.alive && canHitPlayer && overlaps(g, player)) {
        g.alive = false;
        play.explode(g.x, g.y, Colors.guard);
        play.killPlayer();
      }
    }

    this.updateCommander(dt);

    this.drones = this.drones.filter((d) => {
      if (!d.alive) d.dispose();
      return d.alive;
    });
    this.guards = this.guards.filter((g) => {
      if (!g.alive) g.obj.removeFromParent();
      return g.alive;
    });
  }

  /** When no wave is on screen, wait a moment, then send the commander across with the next one. */
  private updateCommander(dt: number) {
    const waveCleared = !this.ufo && this.drones.length === 0;
    const size = this.waveSizes[this.wave];
    if (waveCleared && size !== undefined) {
      this.waveTimer -= dt;
      if (this.waveTimer <= 0) {
        this.wave++;
        this.waveTimer = D.nextWaveDelay;
        this.ufo = new Ufo(Math.random() < 0.5 ? 1 : -1, U.deploySpeed);
        this.play.scene.add(this.ufo.obj);
        for (let i = 0; i < size; i++) {
          this.dropPoints.push({ x: this.spreadX(i, size), aimOffset: this.aimOffset(i, size) });
        }
      }
    }

    const ufo = this.ufo;
    if (!ufo) return;
    ufo.update(dt);

    // Drop a drone when the commander passes over each drop point.
    this.dropPoints = this.dropPoints.filter((point) => {
      const passed = ufo.dir > 0 ? ufo.x >= point.x : ufo.x <= point.x;
      if (!passed) return true;
      this.addDrone(point.x, D.y, point.aimOffset, ufo.y - 6);
      Sound.deploy();
      return false;
    });

    if (!ufo.alive) {
      ufo.obj.removeFromParent();
      this.ufo = null;
      this.dropPoints = []; // shot down (or gone): no more drones are coming
    }
  }

  hitByPlayerShot(shot: Bullet): boolean {
    const play = this.play;

    const ufo = this.ufo;
    if (ufo?.alive && overlaps(shot, ufo)) {
      ufo.alive = false;
      play.addScore(U.points);
      play.popup(ufo.x, ufo.y, String(U.points));
      play.explode(ufo.x, ufo.y, Colors.ufo, 20);
      Sound.bonus();
      return true;
    }

    // Guards are checked first: they shield their drone.
    for (const g of this.guards) {
      if (g.alive && overlaps(shot, g)) {
        g.alive = false;
        play.addScore(g.diving ? G.points * 2 : G.points);
        play.explode(g.x, g.y, Colors.guard, 8);
        Sound.hit();
        return true;
      }
    }

    for (const d of this.drones) {
      if (d.alive && overlaps(shot, d)) {
        d.hp--;
        if (d.hp <= 0) {
          d.alive = false;
          play.addScore(D.points);
          play.popup(d.x, d.y + 8, String(D.points));
          play.explode(d.x, d.y, Colors.drone, 20);
          Sound.bonus();
        } else {
          play.explode(shot.x, shot.y, Colors.droneEye, 4);
          Sound.shieldHit();
        }
        return true;
      }
    }
    return false;
  }

  /** All waves launched and finished: nothing left to fight and nothing still to arrive. */
  isDone(): boolean {
    return (
      this.wave === this.waveSizes.length &&
      !this.ufo &&
      this.dropPoints.length === 0 &&
      this.drones.every((d) => !d.alive) &&
      this.guards.every((g) => !g.alive)
    );
  }

  dispose() {
    for (const d of this.drones) d.dispose();
    for (const g of this.guards) g.obj.removeFromParent();
    this.ufo?.obj.removeFromParent();
  }
}
