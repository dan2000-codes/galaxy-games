import * as THREE from 'three';
import { Block } from './Block';
import type { Bullet } from './Bullet';
import { overlaps } from '../core/Collision';
import { sweep } from '../core/Entity';
import { between } from '../core/Util';
import { Colors, Tuning, VIEW_W } from '../Tuning';

const T = Tuning.barrier;
type State = 'on' | 'warning' | 'off';

/**
 * An arc of bricks above the player that soaks up enemy shots and wears away.
 * It switches off at random for a moment (after a warning flicker), letting shots through.
 * All bricks live in one Group, so hiding the whole barrier is one line.
 */
export class Barrier {
  private readonly group = new THREE.Group();
  private blocks: Block[] = [];
  private state: State = 'on';
  private timer = between(T.onMin, T.onMax);

  constructor(scene: THREE.Scene) {
    const half = VIEW_W / 2 - T.margin;
    for (let row = 0; row < T.rows; row++) {
      for (let x = T.margin; x <= VIEW_W - T.margin; x += T.blockW) {
        const t = (x - VIEW_W / 2) / half; // -1 at the left edge, 0 in the middle, 1 at the right
        const y = T.edgeY + (T.centerY - T.edgeY) * (1 - t * t) - row * T.blockH; // a parabola
        const block = new Block(x, y, Colors.barrier, T.blockW, T.blockH);
        this.blocks.push(block);
        this.group.add(block.obj);
      }
    }
    scene.add(this.group);
  }

  get active(): boolean {
    return this.state !== 'off';
  }

  update(dt: number) {
    this.timer -= dt;
    switch (this.state) {
      case 'on':
        if (this.timer <= 0) {
          this.state = 'warning';
          this.timer = T.warnTime;
        }
        break;
      case 'warning':
        this.group.visible = Math.floor(this.timer * 20) % 2 === 0;
        if (this.timer <= 0) {
          this.state = 'off';
          this.group.visible = false;
          this.timer = between(T.offMin, T.offMax);
        }
        break;
      case 'off':
        if (this.timer <= 0) {
          this.state = 'on';
          this.group.visible = true;
          this.timer = between(T.onMin, T.onMax);
        }
        break;
    }
    this.blocks = sweep(this.blocks);
  }

  /** If an enemy bullet hits a brick, destroy the brick and return true. */
  absorbs(bullet: Bullet): boolean {
    if (!this.active) return false;
    for (const b of this.blocks) {
      if (b.alive && overlaps(bullet, b)) {
        b.alive = false;
        return true;
      }
    }
    return false;
  }

  dispose() {
    this.group.removeFromParent();
  }
}
