import type * as THREE from 'three';
import type { Play } from '../Play';
import type { Bullet } from '../entities/Bullet';

/** An extra scene drawn on top of the main one with its own camera (used by Vortex for real 3D). */
export interface Overlay {
  scene: THREE.Scene;
  camera: THREE.Camera;
}

/**
 * A mission owns its enemies and scenery. The Play world owns the player, bullets,
 * effects and score, and asks the mission about collisions.
 * To add a mission: subclass this and add it to MISSIONS in Play.ts.
 */
export abstract class Mission {
  abstract readonly title: string;
  /** The boss mission ends a loop; beating it raises the rank. */
  readonly isBoss: boolean = false;
  overlay: Overlay | null = null;

  constructor(protected readonly play: Play) {}

  abstract update(dt: number): void;

  /** Return true if the player's shot hit something (the shot is then removed). */
  abstract hitByPlayerShot(shot: Bullet): boolean;

  /** Return true if scenery (like a barrier) absorbed an enemy bullet. */
  blocksEnemyBullet(_bullet: Bullet): boolean {
    return false;
  }

  abstract isComplete(): boolean;

  /** Remove everything this mission added to the scene. */
  abstract dispose(): void;
}
