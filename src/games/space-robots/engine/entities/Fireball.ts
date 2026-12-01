import * as THREE from 'three';
import { quad } from '../core/Entity';
import { Bullet } from './Bullet';
import { Colors, Tuning } from '../Tuning';

const SIZE = Tuning.carrier.fireballSize;

/**
 * The boss's fireball: a big, slow-ish enemy shot. It's just a Bullet with a different
 * look, so the Play world moves it and checks it against the player like any other shot.
 */
export class Fireball extends Bullet {
  private time = 0;

  constructor(x: number, y: number, vx: number, vy: number) {
    super(x, y, vx, vy, Colors.fireballOuter, SIZE - 1, SIZE - 1, Fireball.build()); // hitbox a bit smaller than the art
  }

  private static build(): THREE.Object3D {
    const g = new THREE.Group();
    const inner = quad(Colors.fireballInner, SIZE * 0.65, SIZE * 0.65, 0, 0, 1.1);
    inner.rotation.z = Math.PI / 4; // a diamond inside a square reads as a round blob
    g.add(quad(Colors.fireballOuter, SIZE, SIZE, 0, 0, 1), inner, quad(0xffffff, 2, 2, 0, 0, 1.2));
    return g;
  }

  override update(dt: number) {
    super.update(dt);
    this.time += dt;
    // Spin and pulse so it looks like it's burning.
    this.obj.rotation.z += 8 * dt;
    this.obj.scale.setScalar(1 + 0.15 * Math.sin(this.time * 25));
  }
}
