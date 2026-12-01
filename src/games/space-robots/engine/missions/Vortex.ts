import * as THREE from 'three';
import { Mission } from './Mission';
import type { Play } from '../Play';
import type { Bullet } from '../entities/Bullet';
import { Robot } from '../entities/Robot';
import { overlaps } from '../core/Collision';
import { Sound } from '../core/Sound';
import { pickRandom } from '../core/Util';
import { Colors, Tuning, VIEW_H, VIEW_W } from '../Tuning';

const T = Tuning.vortex;

// A perspective camera placed so that the z = 0 plane lines up exactly with the
// 224x288 virtual screen: at distance CAM_DIST, a 50° field of view is VIEW_H tall.
// So anything at z = 0 appears in the same place as in the flat 2D game, while things
// further away (negative z) shrink toward the center of the screen.
const FOV = 50;
const CAM_DIST = VIEW_H / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2));

type Phase = 'emerge' | 'dive';

interface Diver {
  robot: Robot;
  phase: Phase;
  t: number; // 0 → 1 while emerging
  angle: number; // starting angle of the spiral
  spinDir: number;
  vx: number;
  vy: number;
}

/**
 * Mission 3. Robots spiral out of a tunnel in real 3D, growing as they approach,
 * then dive straight at the player. Robots that escape off the bottom come back later.
 */
export class Vortex extends Mission {
  readonly title = 'VORTEX';

  private readonly scene3d = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(FOV, VIEW_W / VIEW_H, 1, 4000);
  private readonly swirlGeometry = new THREE.BufferGeometry();
  private readonly swirlMaterial = new THREE.PointsMaterial({ size: 3, vertexColors: true });
  private readonly swirl = new THREE.Points(this.swirlGeometry, this.swirlMaterial);
  private divers: Diver[] = [];
  private remaining = T.count;
  private spawnTimer = 0.5;

  constructor(play: Play) {
    super(play);
    this.camera.position.set(VIEW_W / 2, VIEW_H / 2, CAM_DIST);
    this.camera.lookAt(VIEW_W / 2, VIEW_H / 2, 0);
    this.camera.updateMatrixWorld(); // so project() works before the first render
    this.buildTunnel();
    this.overlay = { scene: this.scene3d, camera: this.camera };
  }

  /**
   * Four spiral arms of dots receding into the distance. Rotating them makes the vortex.
   * Near the front the arms flare outward, so they sweep from the vanishing point to the screen edges.
   */
  private buildTunnel() {
    const count = T.tunnelPoints;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const depth = i / count; // 0 = near, 1 = far
      const angle = (i % 4) * (Math.PI / 2) + depth * 14;
      const near = (1 - depth) ** 3; // only the front part flares
      const radius = T.tunnelRadius * (1 + T.tunnelFlare * near);
      positions.set([Math.cos(angle) * radius, Math.sin(angle) * radius, -20 - depth * T.tunnelLength], i * 3);
      const fade = 1 - depth * 0.7;
      colors.set([(0.3 + 0.5 * (1 - depth)) * fade, 0.25 * fade, fade], i * 3);
    }
    this.swirlGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.swirlGeometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.swirl.position.set(T.centerX, T.centerY, 0);
    this.scene3d.add(this.swirl);
  }

  update(dt: number) {
    this.swirl.rotation.z += T.swirlSpin * dt;

    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && this.remaining > 0 && this.divers.length < T.maxActive + this.play.rank - 1) {
      this.spawnTimer = T.spawnInterval / this.play.speedMul;
      this.spawn();
    }

    const player = this.play.player;
    for (const d of this.divers) {
      if (d.phase === 'emerge') this.updateEmerge(d, dt);
      else this.updateDive(d, dt);

      const r = d.robot;
      if (d.phase === 'dive' && r.alive && this.play.playerActive && player.invincible <= 0 && overlaps(r, player)) {
        r.alive = false;
        this.play.explode(r.x, r.y, r.color);
        this.play.killPlayer();
      }
    }

    this.divers = this.divers.filter((d) => {
      if (!d.robot.alive) d.robot.obj.removeFromParent();
      return d.robot.alive;
    });
  }

  private spawn() {
    this.remaining--;
    const robot = new Robot(pickRandom(Colors.robotRows) ?? 0xffffff, 0);
    this.scene3d.add(robot.obj);
    this.divers.push({
      robot,
      phase: 'emerge',
      t: 0,
      angle: Math.random() * Math.PI * 2,
      spinDir: Math.random() < 0.5 ? 1 : -1,
      vx: 0,
      vy: 0,
    });
  }

  /** Spiral outward (polar coordinates: angle + radius) while flying toward the camera (z → 0). */
  private updateEmerge(d: Diver, dt: number) {
    d.t = Math.min(1, d.t + (dt * this.play.speedMul) / T.emergeTime);
    const angle = d.angle + d.spinDir * T.turns * Math.PI * 2 * d.t;
    const radius = T.radius * d.t;
    const r = d.robot;
    r.obj.position.set(
      T.centerX + Math.cos(angle) * radius,
      T.centerY + Math.sin(angle) * radius,
      T.startZ * (1 - d.t),
    );
    r.obj.rotation.z = angle; // tumble while flying out

    if (d.t >= 1) {
      // Arrived at z = 0, which matches the 2D game: now dive at the player.
      d.phase = 'dive';
      r.obj.rotation.z = 0;
      const player = this.play.player;
      const dir = new THREE.Vector2(player.x - r.x, player.y - r.y).normalize();
      const speed = T.diveSpeed * this.play.speedMul;
      d.vx = dir.x * speed;
      d.vy = dir.y * speed;
      this.play.spawnEnemyBullet(r.x, r.y - 6, dir.x, dir.y);
      Sound.dive();
    }
  }

  private updateDive(d: Diver, dt: number) {
    const r = d.robot;
    r.x += d.vx * dt;
    r.y += d.vy * dt;
    if (r.y < -12 || r.x < -12 || r.x > VIEW_W + 12) {
      r.alive = false; // escaped: it'll come back
      this.remaining++;
    }
  }

  /**
   * Where a robot appears on the 2D screen, and how big. project() converts a 3D point
   * into "normalized device coordinates" (-1..1 on both axes), which we map to pixels.
   */
  private screenSpace(r: Robot) {
    const p = r.obj.position.clone().project(this.camera);
    return {
      x: ((p.x + 1) / 2) * VIEW_W,
      y: ((p.y + 1) / 2) * VIEW_H,
      scale: CAM_DIST / (CAM_DIST - r.obj.position.z),
    };
  }

  hitByPlayerShot(shot: Bullet): boolean {
    for (const d of this.divers) {
      const r = d.robot;
      if (!r.alive) continue;
      // The shot is flat 2D, the robot may be far away: compare them in screen space.
      const s = this.screenSpace(r);
      if (Math.abs(s.x - shot.x) * 2 < r.w * s.scale + shot.w && Math.abs(s.y - shot.y) * 2 < r.h * s.scale + shot.h) {
        r.alive = false;
        this.play.addScore(d.phase === 'emerge' ? T.emergePoints : T.divePoints);
        this.play.explode(s.x, s.y, r.color);
        Sound.hit();
        return true;
      }
    }
    return false;
  }

  isComplete(): boolean {
    return this.remaining === 0 && this.divers.length === 0;
  }

  dispose() {
    this.swirlGeometry.dispose();
    this.swirlMaterial.dispose();
    this.scene3d.clear();
    this.overlay = null;
  }
}
