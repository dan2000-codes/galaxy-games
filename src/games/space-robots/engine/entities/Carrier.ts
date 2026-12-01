import * as THREE from 'three';
import { Entity, quad } from '../core/Entity';
import type { Bullet } from './Bullet';
import { Colors, Tuning } from '../Tuning';

const T = Tuning.carrier;
const SEGMENT_HITBOX = 7;
const WING_X = T.ringRadius + 16;

export type CarrierHit = 'core' | 'shield' | 'innerShield' | 'hull' | null;

/** A ring of breakable segments that spins as one (a Group). */
class ShieldRing {
  readonly group = new THREE.Group();
  segments: THREE.Mesh[] = [];

  constructor(radius: number, count: number, color: number, gapEvery = 0) {
    const length = ((Math.PI * 2 * radius) / count) * 0.95;
    for (let i = 0; i < count; i++) {
      if (gapEvery > 0 && i % gapEvery === 0) continue; // starting gaps to shoot through
      const angle = (i / count) * Math.PI * 2;
      const seg = quad(color, length, 3, Math.cos(angle) * radius, Math.sin(angle) * radius, 0.3);
      seg.rotation.z = angle + Math.PI / 2; // lie along the circle
      this.segments.push(seg);
      this.group.add(seg);
    }
  }

  /**
   * Break the segment the shot touches, if any. Segment positions are relative to the
   * spinning ring, so we ask three.js where each one is in the world (getWorldPosition).
   */
  hit(shot: Bullet, worldPos: THREE.Vector3): boolean {
    for (const seg of this.segments) {
      seg.getWorldPosition(worldPos);
      if (
        Math.abs(worldPos.x - shot.x) * 2 < SEGMENT_HITBOX + shot.w &&
        Math.abs(worldPos.y - shot.y) * 2 < SEGMENT_HITBOX + shot.h
      ) {
        seg.removeFromParent();
        this.segments = this.segments.filter((s) => s !== seg);
        return true;
      }
    }
    return false;
  }
}

/**
 * The boss: a small yellow core inside two shield rings spinning in opposite directions
 * (red inside, cyan outside), with wings on each side. Only the yellow core takes damage.
 */
export class Carrier extends Entity {
  /** Outer ring rotation speed in radians per second. */
  spin = T.spin;
  private readonly outer = new ShieldRing(T.ringRadius, T.segments, Colors.shield, T.gapEvery);
  private readonly inner = new ShieldRing(T.innerRadius, T.innerSegments, Colors.carrierCore);
  private readonly flash: THREE.Mesh;
  private flashTimer = 0;
  private readonly worldPos = new THREE.Vector3(); // reused to avoid garbage every frame

  constructor(x: number, y: number, public hp: number) {
    super(new THREE.Group(), T.coreSize, T.coreSize); // w/h = the yellow core's hitbox
    this.x = x;
    this.y = y;

    for (const side of [-1, 1]) {
      this.obj.add(
        quad(Colors.carrierHull, 14, 3, side * (T.ringRadius + 7), 0), // strut
        quad(Colors.carrierHull, 12, 14, side * WING_X, 0), // wing
        quad(Colors.carrierAccent, 4, 10, side * WING_X, 0, 0.1),
      );
    }
    this.obj.add(quad(Colors.carrierCoreInner, T.coreSize, T.coreSize, 0, 0, 0.1));
    this.flash = quad(0xffffff, T.coreSize, T.coreSize, 0, 0, 0.2);
    this.flash.visible = false;
    this.obj.add(this.flash, this.outer.group, this.inner.group);
  }

  override update(dt: number) {
    this.outer.group.rotation.z += this.spin * dt;
    this.inner.group.rotation.z += this.spin * (T.innerSpin / T.spin) * dt;
    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      this.flash.visible = this.flashTimer > 0;
    }
  }

  /** Work out what (if anything) a player shot hit. Shield segments break; the core loses hp. */
  hitTest(shot: Bullet): CarrierHit {
    if (this.outer.hit(shot, this.worldPos)) return 'shield';
    if (this.inner.hit(shot, this.worldPos)) return 'innerShield';

    const dx = Math.abs(shot.x - this.x);
    const dy = Math.abs(shot.y - this.y);
    if (dx * 2 < this.w + shot.w && dy * 2 < this.h + shot.h) {
      this.hp--;
      this.flashTimer = 0.08;
      return 'core';
    }
    // Wings and struts just block shots.
    const wingHit = Math.abs(dx - WING_X) * 2 < 12 + shot.w && dy * 2 < 14 + shot.h;
    const strutHit = dx > T.ringRadius && dx < WING_X && dy * 2 < 3 + shot.h;
    return wingHit || strutHit ? 'hull' : null;
  }
}
