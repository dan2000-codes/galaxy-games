import * as THREE from 'three';
import { Entity, quad } from '../core/Entity';
import { Colors, Tuning, VIEW_W } from '../Tuning';

/** The commander saucer that flies across the top of the screen. dir: 1 = left→right, -1 = right→left. */
export class Ufo extends Entity {
  private lights: THREE.Mesh[] = [];
  private time = 0;

  constructor(readonly dir: number, private readonly speed: number) {
    super(new THREE.Group(), 20, 8);
    this.obj.add(
      quad(Colors.ufo, 20, 3, 0, -1), // rim
      quad(Colors.ufo, 14, 2, 0, 1.5), // upper hull
      quad(Colors.ufoDome, 8, 3, 0, 4), // dome
    );
    for (const lx of [-6, 0, 6]) {
      const light = quad(Colors.ufoLight, 2, 1, lx, -1, 0.1);
      this.lights.push(light);
      this.obj.add(light);
    }
    this.x = dir > 0 ? -16 : VIEW_W + 16;
    this.y = Tuning.ufo.y;
  }

  override update(dt: number) {
    this.time += dt;
    this.x += this.dir * this.speed * dt;
    // Chase-light animation.
    this.lights.forEach((light, i) => {
      light.visible = (Math.floor(this.time * 8) + i) % 3 !== 0;
    });
    if (this.x < -20 || this.x > VIEW_W + 20) this.alive = false;
  }
}
