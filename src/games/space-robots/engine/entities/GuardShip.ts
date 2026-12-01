import * as THREE from 'three';
import { Entity, quad } from '../core/Entity';
import { between, lerp } from '../core/Util';
import type { BeamDrone } from './BeamDrone';
import { Colors, Tuning, VIEW_W } from '../Tuning';

const G = Tuning.guards;

/**
 * A small escort that keeps station next to a beam drone, soaking up the player's shots
 * and firing now and then. If its drone is destroyed it breaks away and dives at the player.
 */
export class GuardShip extends Entity {
  diving = false;
  private vx = 0;
  private vy = 0;
  private fireTimer = between(G.fireMin, G.fireMax);

  constructor(readonly leader: BeamDrone, private readonly offsetX: number, private readonly offsetY: number) {
    super(new THREE.Group(), G.w, G.h);
    const w = G.w;
    const h = G.h;
    this.obj.add(
      quad(Colors.guard, w, h * 0.35, 0, h * 0.2), // wings
      quad(Colors.guard, w * 0.2, h * 0.3, -w * 0.4, h * 0.45), // wing tips
      quad(Colors.guard, w * 0.2, h * 0.3, w * 0.4, h * 0.45),
      quad(Colors.guard, w * 0.45, h * 0.55, 0, -h * 0.2), // nose, pointing down
      quad(Colors.guardCockpit, w * 0.25, h * 0.25, 0, h * 0.1, 0.1),
    );
    this.x = leader.x + offsetX;
    this.y = leader.y + offsetY;
  }

  /** Glide toward our slot beside the leader. Returns true when it's time to shoot. */
  escort(dt: number): boolean {
    // Moving a fixed fraction of the remaining distance each step gives a smooth catch-up.
    // Using exp() makes that fraction independent of the step size.
    const k = 1 - Math.exp(-G.followRate * dt);
    this.x = lerp(this.x, this.leader.x + this.offsetX, k);
    this.y = lerp(this.y, this.leader.y + this.offsetY, k);

    this.fireTimer -= dt;
    if (this.fireTimer > 0) return false;
    this.fireTimer = between(G.fireMin, G.fireMax);
    return true;
  }

  /** Leave formation and fly straight at (targetX, targetY). */
  breakAway(targetX: number, targetY: number, speed: number) {
    const dir = new THREE.Vector2(targetX - this.x, targetY - this.y).normalize();
    this.diving = true;
    this.vx = dir.x * speed;
    this.vy = dir.y * speed;
  }

  override update(dt: number) {
    if (!this.diving) return;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    if (this.y < -10 || this.x < -10 || this.x > VIEW_W + 10) this.alive = false;
  }
}
