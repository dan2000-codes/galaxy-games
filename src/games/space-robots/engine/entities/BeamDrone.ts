import * as THREE from 'three';
import { Entity, quad, UNIT_QUAD } from '../core/Entity';
import { Sound } from '../core/Sound';
import { between, clamp } from '../core/Util';
import { Colors, Tuning, VIEW_W } from '../Tuning';

const T = Tuning.drones;
// Keep drones far enough from the screen edges that their guard ships stay on screen.
const EDGE = Math.max(...Tuning.guards.offsets.map((o) => Math.abs(o.x))) + Tuning.guards.w / 2 + 2;
type State = 'arrive' | 'move' | 'charge' | 'fire';

/**
 * Drifts toward the player, stops, glows as a warning, then fires a beam straight down.
 * The warning glow is what makes the attack fair: you always get time to dodge.
 */
export class BeamDrone extends Entity {
  private state: State = 'move';
  private timer = between(T.idleMin, T.idleMax);
  // These two materials are this drone's own (not shared), because their opacity animates.
  // That also means we must dispose() them when the drone is removed.
  private readonly glowMaterial = new THREE.MeshBasicMaterial({ color: Colors.beam, transparent: true, opacity: 0 });
  private readonly beamMaterial = new THREE.MeshBasicMaterial({ color: Colors.beam, transparent: true, opacity: 0.9 });
  private readonly glow: THREE.Mesh;
  private readonly beam: THREE.Mesh;
  private readonly patrolY: number;

  /** y is the patrol height. Pass a higher startY to have the drone descend into place first. */
  constructor(x: number, y: number, public hp: number, private readonly aimOffset: number, startY = y) {
    super(new THREE.Group(), 16, 8);
    this.x = x;
    this.y = startY;
    this.patrolY = y;
    if (startY > y) this.state = 'arrive';

    this.glow = new THREE.Mesh(UNIT_QUAD, this.glowMaterial);
    this.glow.position.set(0, -5, 0.2);

    // The beam hangs from the drone's emitter down past the bottom of the screen.
    this.beam = new THREE.Mesh(UNIT_QUAD, this.beamMaterial);
    this.beam.scale.set(T.beamWidth, y, 1);
    this.beam.position.set(0, -4 - y / 2, -0.1);
    this.beam.visible = false;

    this.obj.add(
      quad(Colors.drone, 16, 4, 0, 0), // body
      quad(Colors.drone, 8, 3, 0, 3.5), // top
      quad(Colors.droneEye, 4, 2, 0, -3, 0.1), // emitter
      quad(Colors.drone, 2, 4, -7, -3), // legs
      quad(Colors.drone, 2, 4, 7, -3),
      this.glow,
      this.beam,
    );
  }

  get firing(): boolean {
    return this.state === 'fire';
  }

  override update(dt: number, playerX = this.x) {
    this.timer -= dt;
    switch (this.state) {
      case 'arrive':
        this.y = Math.max(this.patrolY, this.y - T.arriveSpeed * dt);
        if (this.y <= this.patrolY) {
          this.state = 'move';
          this.timer = between(T.idleMin, T.idleMax);
        }
        break;
      case 'move': {
        const dx = playerX + this.aimOffset - this.x;
        this.x = clamp(this.x + Math.sign(dx) * Math.min(T.speed * dt, Math.abs(dx)), EDGE, VIEW_W - EDGE);
        if (this.timer <= 0) {
          this.state = 'charge';
          this.timer = T.chargeTime;
          Sound.charge(T.chargeTime);
        }
        break;
      }
      case 'charge': {
        const k = 1 - this.timer / T.chargeTime; // 0 → 1 while charging
        this.glowMaterial.opacity = Math.max(0, k * (0.6 + 0.4 * Math.sin(k * 40)));
        this.glow.scale.set(4 + 8 * k, 4 + 8 * k, 1);
        if (this.timer <= 0) {
          this.state = 'fire';
          this.timer = T.fireTime;
          this.beam.visible = true;
          this.glowMaterial.opacity = 1;
          Sound.beam(T.fireTime);
        }
        break;
      }
      case 'fire':
        this.beamMaterial.opacity = 0.6 + Math.random() * 0.4; // crackle
        if (this.timer <= 0) {
          this.state = 'move';
          this.timer = between(T.idleMin, T.idleMax);
          this.beam.visible = false;
          this.glowMaterial.opacity = 0;
        }
        break;
    }
  }

  /** Is the beam on and touching this entity? */
  beamHits(target: Entity): boolean {
    return this.firing && Math.abs(target.x - this.x) * 2 < T.beamWidth + target.w && target.y < this.y;
  }

  dispose() {
    this.obj.removeFromParent();
    this.glowMaterial.dispose();
    this.beamMaterial.dispose();
  }
}
