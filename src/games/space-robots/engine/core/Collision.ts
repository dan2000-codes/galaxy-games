import type { Entity } from './Entity';

/** Axis-aligned bounding box test using each entity's centered hitbox. */
export function overlaps(a: Entity, b: Entity): boolean {
  return Math.abs(a.x - b.x) * 2 < a.w + b.w && Math.abs(a.y - b.y) * 2 < a.h + b.h;
}
