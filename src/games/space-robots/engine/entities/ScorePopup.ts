import * as THREE from 'three';
import { Entity, UNIT_QUAD } from '../core/Entity';
import { Tuning } from '../Tuning';

// three.js can't draw text directly. The simple trick: draw the text onto a small
// 2D <canvas>, then use that canvas as a texture on a quad. Cached so "500" is only drawn once.
const materials = new Map<string, THREE.MeshBasicMaterial>();

function textMaterial(text: string, color: number): THREE.MeshBasicMaterial {
  const key = `${text}|${color}`;
  let material = materials.get(key);
  if (!material) {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 16;
    const g = canvas.getContext('2d')!;
    g.font = 'bold 13px "Courier New", monospace';
    g.fillStyle = '#' + color.toString(16).padStart(6, '0');
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 32, 8);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    material = new THREE.MeshBasicMaterial({ map: texture, transparent: true });
    materials.set(key, material);
  }
  return material;
}

/** A bonus score ("500") that floats upward briefly. */
export class ScorePopup extends Entity {
  private life = Tuning.popupTime;

  constructor(x: number, y: number, text: string, color = 0xffffff) {
    super(new THREE.Mesh(UNIT_QUAD, textMaterial(text, color)), 0, 0);
    this.obj.scale.set(32, 8, 1); // same 4:1 shape as the canvas
    this.x = x;
    this.y = y;
    this.obj.position.z = 2;
  }

  override update(dt: number) {
    this.life -= dt;
    this.y += 8 * dt;
    if (this.life <= 0) this.alive = false;
  }
}
