import * as THREE from 'three';
import { Entity, quad } from '../core/Entity';
import { Input } from '../core/Input';
import { Colors, Tuning, VIEW_W } from '../Tuning';

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

export class Player extends Entity {
  /** Seconds of invincibility left after respawning. The ship blinks meanwhile. */
  invincible = 0;

  constructor() {
    super(new THREE.Group(), 11, 7);
    this.obj.add(
      quad(Colors.player, 13, 3, 0, -2), // wings
      quad(Colors.player, 7, 3, 0, 1), // body
      quad(Colors.playerShot, 2, 3, 0, 4), // cannon tip
    );
    this.reset();
  }

  reset() {
    this.x = VIEW_W / 2;
    this.y = Tuning.player.minY + 6;
    this.obj.visible = true;
  }

  override update(dt: number) {
    const t = Tuning.player;
    const dx = (Input.right ? 1 : 0) - (Input.left ? 1 : 0);
    const dy = (Input.up ? 1 : 0) - (Input.down ? 1 : 0);
    this.x = clamp(this.x + dx * t.speed * dt, t.minX, t.maxX);
    this.y = clamp(this.y + dy * t.speed * dt, t.minY, t.maxY);

    if (this.invincible > 0) {
      this.invincible -= dt;
      this.obj.visible = Math.floor(this.invincible * 12) % 2 === 0;
    } else {
      this.obj.visible = true;
    }
  }
}
