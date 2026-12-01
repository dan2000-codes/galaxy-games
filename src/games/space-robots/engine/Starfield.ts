import * as THREE from 'three';
import { VIEW_H, VIEW_W } from './Tuning';

/** Background stars drifting downward. Faster stars are brighter, which suggests depth. */
export class Starfield {
  private positions: Float32Array;
  private speeds: number[] = [];
  private geometry = new THREE.BufferGeometry();
  private material = new THREE.PointsMaterial({ size: 1, sizeAttenuation: false, vertexColors: true });

  constructor(scene: THREE.Scene, count = 90) {
    this.positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const speed = 5 + Math.random() * 30;
      const bright = 0.25 + (speed / 35) * 0.75;
      this.speeds.push(speed);
      this.positions.set([Math.random() * VIEW_W, Math.random() * VIEW_H, -5], i * 3);
      colors.set([bright * 0.8, bright * 0.9, bright], i * 3);
    }
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    scene.add(new THREE.Points(this.geometry, this.material));
  }

  /** Point size is in screen pixels, so match it to one virtual pixel. */
  setScale(scale: number) {
    this.material.size = Math.max(1, Math.round(scale));
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }

  update(dt: number) {
    this.speeds.forEach((speed, i) => {
      let y = (this.positions[i * 3 + 1] ?? 0) - speed * dt;
      if (y < 0) {
        y += VIEW_H;
        this.positions[i * 3] = Math.random() * VIEW_W;
      }
      this.positions[i * 3 + 1] = y;
    });
    this.geometry.getAttribute('position').needsUpdate = true;
  }
}
