import { Entity, quad } from '../core/Entity';

/** One brick of a destructible barrier. */
export class Block extends Entity {
  constructor(x: number, y: number, color: number, w: number, h: number) {
    super(quad(color, w - 0.5, h - 0.5), w, h); // small gap so bricks are visible
    this.x = x;
    this.y = y;
  }
}
