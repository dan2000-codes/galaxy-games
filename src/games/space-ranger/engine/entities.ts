/** The player ship and the pirates: movement, steering and AI. */
import * as THREE from 'three';
import { PIRATE, SHIP } from '../config';
import { createPirateShip, createPlayerShip, type ShipModel } from './models';

const FORWARD = new THREE.Vector3(0, 0, -1);
const UP = new THREE.Vector3(0, 1, 0);
const _v = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();

export const forwardOf = (q: THREE.Quaternion, out = new THREE.Vector3()) => out.copy(FORWARD).applyQuaternion(q);

/** Rotate `q` toward facing `dir`, by at most `maxAngle` radians (keeps roll stable using the current up). */
export function turnToward(q: THREE.Quaternion, dir: THREE.Vector3, maxAngle: number) {
  if (dir.lengthSq() < 1e-6) return;
  const up = _v.copy(UP).applyQuaternion(q);
  _m.lookAt(new THREE.Vector3(), dir, up); // -Z of the result points along dir
  _q.setFromRotationMatrix(_m);
  q.rotateTowards(_q, maxAngle);
}

/** Where to aim so a bolt at `speed` meets a target moving at `vel` (first-order lead). */
export function leadPoint(from: THREE.Vector3, target: THREE.Vector3, vel: THREE.Vector3, speed: number, out = new THREE.Vector3()) {
  const t = from.distanceTo(target) / speed;
  return out.copy(vel).multiplyScalar(t).add(target);
}

export class PlayerShip {
  readonly model: ShipModel = createPlayerShip();
  readonly group = this.model.group;
  readonly vel = new THREE.Vector3();
  /** Current turn rates (pitch, yaw, roll) – eased toward the input for smooth handling. */
  private readonly rates = new THREE.Vector3();
  throttle = 0.35;
  boosting = false;
  shield = 60;
  hull = SHIP.hullMax;
  sinceHit = 99;
  fireCooldown = 0;
  gunSide = 1;
  alive = true;

  get pos() {
    return this.group.position;
  }
  get quat() {
    return this.group.quaternion;
  }
  get speed() {
    return this.vel.length();
  }

  /**
   * steer: pitch/yaw/roll in -1..1. Positive pitch = nose up, positive yaw = nose left,
   * positive roll = roll left.
   */
  update(dt: number, steer: { pitch: number; yaw: number; roll: number }, throttleDelta: number, boost: boolean, shieldMax: number) {
    this.throttle = Math.min(1, Math.max(0, this.throttle + throttleDelta * SHIP.throttleRate * dt));
    this.boosting = boost && this.throttle > 0.05;
    const k = 1 - Math.exp(-6 * dt);
    this.rates.x += (steer.pitch * SHIP.pitchRate - this.rates.x) * k;
    this.rates.y += (steer.yaw * SHIP.yawRate - this.rates.y) * k;
    this.rates.z += (steer.roll * SHIP.rollRate - this.rates.z) * k;
    _q.setFromEuler(_e.set(this.rates.x * dt, this.rates.y * dt, this.rates.z * dt, 'XYZ'));
    this.quat.multiply(_q).normalize();

    const target = this.throttle * SHIP.maxSpeed * (this.boosting ? SHIP.boostMult : 1);
    const want = forwardOf(this.quat, _v).multiplyScalar(target);
    this.vel.lerp(want, 1 - Math.exp(-SHIP.grip * dt));
    this.pos.addScaledVector(this.vel, dt);

    this.sinceHit += dt;
    this.fireCooldown -= dt;
    if (this.sinceHit > SHIP.shieldRegenDelay) this.shield = Math.min(shieldMax, this.shield + SHIP.shieldRegen * dt);

    const flame = 1.6 + this.throttle * 2.2 + (this.boosting ? 2.5 : 0);
    for (const e of this.model.engines) e.scale.setScalar(flame * (0.9 + Math.random() * 0.2));
  }

  /** Returns true if the hull was hit (shield down). */
  damage(amount: number): boolean {
    this.sinceHit = 0;
    const absorbed = Math.min(this.shield, amount);
    this.shield -= absorbed;
    const rest = amount - absorbed;
    if (rest > 0) this.hull = Math.max(0, this.hull - rest);
    return rest > 0;
  }
}

type PirateState = 'patrol' | 'attack' | 'evade' | 'flee';

const CALLSIGNS = ['Rust', 'Viper', 'Jackal', 'Cinder', 'Mako', 'Hex', 'Scrap', 'Wraith', 'Gash', 'Talon', 'Crow', 'Brine'];
let pirateCount = 0;

export class Pirate {
  readonly model: ShipModel = createPirateShip();
  readonly group = this.model.group;
  readonly vel = new THREE.Vector3();
  readonly home: THREE.Vector3;
  readonly name = `${CALLSIGNS[pirateCount++ % CALLSIGNS.length]}-${10 + Math.floor(Math.random() * 89)}`;
  hull: number;
  readonly hullMax: number;
  state: PirateState = 'patrol';
  private timer = 0;
  private fireCd = Math.random() * PIRATE.fireCooldown;
  private patrolAngle = Math.random() * Math.PI * 2;
  private readonly evadeDir = new THREE.Vector3();
  private fled = false;
  alive = true;

  constructor(pos: THREE.Vector3, hull: number) {
    this.group.position.copy(pos);
    this.home = pos.clone();
    this.hull = this.hullMax = hull;
    this.group.quaternion.setFromEuler(new THREE.Euler(0, Math.random() * Math.PI * 2, 0));
  }

  get pos() {
    return this.group.position;
  }

  /** Runs the AI. `fire(from, dir)` is called when the pirate shoots. */
  update(dt: number, player: PlayerShip, fire: (from: THREE.Vector3, dir: THREE.Vector3) => void) {
    const toPlayer = _v.copy(player.pos).sub(this.pos);
    const dist = toPlayer.length();
    const dir = new THREE.Vector3();
    let speed = PIRATE.speed;
    let turn = PIRATE.turnRate;
    this.timer -= dt;
    this.fireCd -= dt;

    switch (this.state) {
      case 'patrol': {
        this.patrolAngle += dt * 0.12;
        const a = this.patrolAngle;
        dir.set(Math.cos(a) * 700, Math.sin(a * 0.7) * 150, Math.sin(a) * 700).add(this.home).sub(this.pos);
        speed *= 0.45;
        if (player.alive && dist < PIRATE.aggroRange) this.state = 'attack';
        break;
      }
      case 'attack': {
        if (!player.alive) {
          this.state = 'patrol';
          break;
        }
        leadPoint(this.pos, player.pos, player.vel, PIRATE.laserSpeed, dir).sub(this.pos);
        if (dist < 260) {
          // Too close: break away for a moment, then come round again.
          this.state = 'evade';
          this.timer = 1.2 + Math.random() * 1.2;
          this.evadeDir.randomDirection().addScaledVector(toPlayer, -1 / Math.max(dist, 1)).normalize();
        } else if (!this.fled && this.hull < this.hullMax * 0.3 && Math.random() < 0.5 * dt) {
          this.state = 'flee';
          this.fled = true;
          this.timer = 6;
        }
        const fwd = forwardOf(this.group.quaternion);
        if (this.fireCd <= 0 && dist < PIRATE.fireRange && fwd.dot(dir.clone().normalize()) > Math.cos(PIRATE.fireCone)) {
          this.fireCd = PIRATE.fireCooldown * (0.7 + Math.random() * 0.6);
          const shot = dir.clone().normalize();
          shot.x += (Math.random() - 0.5) * PIRATE.inaccuracy * 2;
          shot.y += (Math.random() - 0.5) * PIRATE.inaccuracy * 2;
          fire(this.pos.clone().addScaledVector(fwd, 8), shot.normalize());
        }
        break;
      }
      case 'evade':
        dir.copy(this.evadeDir);
        turn *= 1.6;
        if (this.timer <= 0) this.state = 'attack';
        break;
      case 'flee':
        dir.copy(toPlayer).negate();
        speed *= 1.25;
        if (this.timer <= 0) this.state = 'attack';
        break;
    }

    turnToward(this.group.quaternion, dir, turn * dt);
    const want = forwardOf(this.group.quaternion).multiplyScalar(speed);
    this.vel.lerp(want, 1 - Math.exp(-2 * dt));
    this.pos.addScaledVector(this.vel, dt);
    this.model.engines[0]!.scale.setScalar(4 + (speed / PIRATE.speed) * 3 * (0.85 + Math.random() * 0.3));
  }

  /** Being shot makes even a patrolling pirate fight back. */
  hit(amount: number) {
    this.hull -= amount;
    if (this.state === 'patrol') this.state = 'attack';
    if (this.hull <= 0) this.alive = false;
  }
}
