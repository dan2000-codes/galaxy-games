import * as THREE from 'three';
import { Entity, quad } from '../core/Entity';
import { lerp } from '../core/Util';
import { Colors } from '../Tuning';

interface Flight {
  fromX: number; fromY: number;
  toX: number; toY: number;
  t: number; duration: number;
}

/** A little robot built from colored squares. col/row are its slot in a formation. */
export class Robot extends Entity {
  private armL: THREE.Mesh;
  private armR: THREE.Mesh;
  private armsUp = false;
  private flight: Flight | null = null;

  constructor(readonly color: number, readonly points: number, readonly col = 0, readonly row = 0) {
    super(new THREE.Group(), 12, 10);
    this.armL = quad(color, 2, 4, -6, -3);
    this.armR = quad(color, 2, 4, 6, -3);
    this.obj.add(
      quad(color, 10, 6, 0, -2), // body
      quad(color, 6, 3, 0, 2.5), // head
      quad(color, 1, 2, 0, 5), // antenna
      quad(Colors.eye, 1.5, 1.5, -1.5, 2.5, 0.1), // eyes sit slightly in front
      quad(Colors.eye, 1.5, 1.5, 1.5, 2.5, 0.1),
      this.armL,
      this.armR,
    );
  }

  /** Two-frame walk animation: swing the arms. */
  flip() {
    this.armsUp = !this.armsUp;
    const y = this.armsUp ? -1 : -3;
    this.armL.position.y = y;
    this.armR.position.y = y;
  }

  /** Glide from the current position to (x, y), slowing down at the end. */
  flyTo(x: number, y: number, duration: number) {
    this.flight = { fromX: this.x, fromY: this.y, toX: x, toY: y, t: 0, duration };
  }

  get flying(): boolean {
    return this.flight !== null;
  }

  override update(dt: number) {
    const f = this.flight;
    if (!f) return;
    f.t = Math.min(f.t + dt, f.duration);
    const k = f.t / f.duration;
    const ease = 1 - (1 - k) * (1 - k); // "ease out": fast start, gentle landing
    this.x = lerp(f.fromX, f.toX, ease);
    this.y = lerp(f.fromY, f.toY, ease);
    if (k >= 1) this.flight = null;
  }
}
