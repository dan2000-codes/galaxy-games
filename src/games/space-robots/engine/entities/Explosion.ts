import * as THREE from 'three';
import { Entity, quad } from '../core/Entity';

/** A burst of small squares flying outward and shrinking. */
export class Explosion extends Entity {
  private parts: { mesh: THREE.Mesh; vx: number; vy: number }[] = [];
  private life: number;

  constructor(x: number, y: number, color: number, count = 10, private readonly duration = 0.6) {
    super(new THREE.Group(), 0, 0);
    this.x = x;
    this.y = y;
    this.life = duration;
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 20 + Math.random() * 70;
      const mesh = quad(color, 2, 2, 0, 0, 0.5);
      this.obj.add(mesh);
      this.parts.push({ mesh, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed });
    }
  }

  override update(dt: number) {
    this.life -= dt;
    if (this.life <= 0) {
      this.alive = false;
      return;
    }
    const k = this.life / this.duration; // 1 â†’ 0
    for (const p of this.parts) {
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.scale.setScalar(0.5 + 2 * k);
    }
  }
}
