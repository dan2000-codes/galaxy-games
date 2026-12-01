/** Pooled laser bolts, explosions/sparks, and the space dust that shows your speed. */
import * as THREE from 'three';
import { glowSprite } from './models';
import { glowTexture } from './textures';

const NOSE = new THREE.Vector3(0, 0, -1);

export interface Bolt {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  prev: THREE.Vector3;
  life: number;
  owner: 'player' | 'pirate';
  damage: number;
  active: boolean;
}

export class Lasers {
  readonly group = new THREE.Group();
  private readonly pool: Bolt[] = [];
  private readonly geo = new THREE.BoxGeometry(0.45, 0.45, 16);
  private readonly mats = {
    player: new THREE.MeshBasicMaterial({ color: 0x7dfcff, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }),
    pirate: new THREE.MeshBasicMaterial({ color: 0xff4a3a, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }),
  };

  fire(from: THREE.Vector3, dir: THREE.Vector3, speed: number, life: number, owner: Bolt['owner'], damage: number, inheritVel?: THREE.Vector3) {
    let b = this.pool.find((x) => !x.active);
    if (!b) {
      b = { mesh: new THREE.Mesh(this.geo, this.mats.player), vel: new THREE.Vector3(), prev: new THREE.Vector3(), life: 0, owner, damage, active: false };
      this.pool.push(b);
      this.group.add(b.mesh);
    }
    b.active = true;
    b.owner = owner;
    b.damage = damage;
    b.life = life;
    b.mesh.material = this.mats[owner];
    b.mesh.visible = true;
    b.mesh.position.copy(from);
    b.prev.copy(from);
    b.mesh.quaternion.setFromUnitVectors(NOSE, dir);
    b.vel.copy(dir).multiplyScalar(speed);
    if (inheritVel) b.vel.add(inheritVel);
  }

  /** Moves bolts; `hit(bolt)` checks the swept segment prev→pos and returns true to consume it. */
  update(dt: number, hit: (b: Bolt) => boolean) {
    for (const b of this.pool) {
      if (!b.active) continue;
      b.prev.copy(b.mesh.position);
      b.mesh.position.addScaledVector(b.vel, dt);
      b.life -= dt;
      if (b.life <= 0 || hit(b)) this.kill(b);
    }
  }

  clear() {
    for (const b of this.pool) this.kill(b);
  }

  private kill(b: Bolt) {
    b.active = false;
    b.mesh.visible = false;
  }
}

/** Distance from point c to segment a–b (squared). */
export function segmentDistSq(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) {
  const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
  const len = abx * abx + aby * aby + abz * abz || 1;
  const t = Math.max(0, Math.min(1, ((c.x - a.x) * abx + (c.y - a.y) * aby + (c.z - a.z) * abz) / len));
  const dx = a.x + abx * t - c.x, dy = a.y + aby * t - c.y, dz = a.z + abz * t - c.z;
  return dx * dx + dy * dy + dz * dz;
}

interface Burst {
  points: THREE.Points;
  vel: Float32Array;
  flash: THREE.Sprite;
  life: number;
  maxLife: number;
  size: number;
}

/** Explosions and hit sparks: an additive flash plus a cloud of glowing particles. */
export class Explosions {
  readonly group = new THREE.Group();
  private bursts: Burst[] = [];

  spawn(at: THREE.Vector3, color: THREE.ColorRepresentation, size = 1, count = 90, inherit?: THREE.Vector3) {
    const pos = new Float32Array(count * 3);
    const vel = new Float32Array(count * 3);
    const v = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      pos.set([at.x, at.y, at.z], i * 3);
      v.randomDirection().multiplyScalar((20 + Math.random() * 90) * size);
      if (inherit) v.addScaledVector(inherit, 0.6);
      vel.set([v.x, v.y, v.z], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const points = new THREE.Points(
      geo,
      new THREE.PointsMaterial({ color, size: 5 * size, map: glowTexture(), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }),
    );
    const flash = glowSprite(0xffffff, 10 * size);
    flash.position.copy(at);
    this.group.add(points, flash);
    const maxLife = 0.6 + size * 0.5;
    this.bursts.push({ points, vel, flash, life: maxLife, maxLife, size });
  }

  update(dt: number) {
    this.bursts = this.bursts.filter((b) => {
      b.life -= dt;
      const t = 1 - b.life / b.maxLife;
      const attr = b.points.geometry.attributes.position as THREE.BufferAttribute;
      const p = attr.array as Float32Array;
      const drag = Math.exp(-1.5 * dt);
      for (let i = 0; i < p.length; i++) {
        b.vel[i]! *= drag;
        p[i]! += b.vel[i]! * dt;
      }
      attr.needsUpdate = true;
      (b.points.material as THREE.PointsMaterial).opacity = Math.max(0, 1 - t);
      b.flash.scale.setScalar(b.size * (10 + 70 * Math.min(1, t * 4)));
      b.flash.material.opacity = Math.max(0, 1 - t * 3);
      if (b.life > 0) return true;
      this.group.remove(b.points, b.flash);
      b.points.geometry.dispose();
      (b.points.material as THREE.Material).dispose();
      b.flash.material.dispose();
      return false;
    });
  }

  clear() {
    for (const b of this.bursts) b.life = 0;
    this.update(0);
  }
}

/** Specks of dust wrapped in a box around the ship: the only way to *feel* speed in empty space. */
export class Dust {
  readonly points: THREE.Points;
  private readonly size = 900;

  constructor(count = 450) {
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < pos.length; i++) pos[i] = (Math.random() - 0.5) * this.size;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.points = new THREE.Points(
      geo,
      new THREE.PointsMaterial({ color: 0x9fb4d8, size: 1.6, map: glowTexture(), transparent: true, opacity: 0.7, depthWrite: false }),
    );
    this.points.frustumCulled = false;
  }

  update(centre: THREE.Vector3) {
    const attr = this.points.geometry.attributes.position as THREE.BufferAttribute;
    const p = attr.array as Float32Array;
    const h = this.size / 2;
    for (let i = 0; i < p.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        const c = k === 0 ? centre.x : k === 1 ? centre.y : centre.z;
        let d = p[i + k]! - c;
        if (d > h) d -= this.size;
        else if (d < -h) d += this.size;
        p[i + k] = c + d;
      }
    }
    attr.needsUpdate = true;
  }
}

/** Hyperspace tunnel: streaks rushing past, attached to the camera. */
export class Tunnel {
  readonly lines: THREE.LineSegments;
  private readonly z: Float32Array;
  private readonly count = 500;

  constructor() {
    const pos = new Float32Array(this.count * 6);
    this.z = new Float32Array(this.count);
    for (let i = 0; i < this.count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 6 + Math.random() * 40;
      const x = Math.cos(a) * r, y = Math.sin(a) * r;
      pos.set([x, y, 0, x, y, 0], i * 6);
      this.z[i] = -Math.random() * 600;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.lines = new THREE.LineSegments(
      geo,
      new THREE.LineBasicMaterial({ color: 0x9fdcff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    this.lines.frustumCulled = false;
    this.lines.visible = false;
  }

  /** t: 0..1 through the jump. */
  update(dt: number, t: number) {
    this.lines.visible = t > 0 && t < 1;
    const speed = 200 + Math.sin(Math.PI * t) * 2400;
    const p = (this.lines.geometry.attributes.position as THREE.BufferAttribute).array as Float32Array;
    for (let i = 0; i < this.count; i++) {
      let z = this.z[i]! + speed * dt;
      if (z > 0) z -= 600;
      this.z[i] = z;
      p[i * 6 + 2] = z;
      p[i * 6 + 5] = z - 10 - speed * 0.04;
    }
    this.lines.geometry.attributes.position!.needsUpdate = true;
    (this.lines.material as THREE.LineBasicMaterial).opacity = Math.sin(Math.PI * t) * 0.9;
  }
}
