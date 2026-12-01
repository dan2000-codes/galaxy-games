import type * as THREE from 'three';
import { Entity, quad } from '../core/Entity';
import { VIEW_H, VIEW_W } from '../Tuning';

/**
 * Used for both player and enemy shots. Velocity is in pixels per second; vy > 0 moves up.
 * Pass `look` to draw something other than a plain colored bar (see Fireball).
 */
export class Bullet extends Entity {
  constructor(
    x: number, y: number,
    private vx: number, private vy: number,
    color: number, w: number, h: number,
    look: THREE.Object3D = quad(color, w, h, 0, 0, 1),
  ) {
    super(look, w, h);
    this.x = x;
    this.y = y;
    // Point the shot along its direction of travel (a straight-down shot needs no rotation).
    this.obj.rotation.z = Math.atan2(vy, vx) - Math.PI / 2;
  }

  override update(dt: number) {
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    if (this.y > VIEW_H + 8 || this.y < -8 || this.x < -8 || this.x > VIEW_W + 8) this.alive = false;
  }
}
