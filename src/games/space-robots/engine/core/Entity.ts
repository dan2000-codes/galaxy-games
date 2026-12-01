import * as THREE from 'three';

// One shared 1x1 square, scaled per mesh. One material per color.
// Sharing these means we never have to dispose them.
export const UNIT_QUAD = new THREE.PlaneGeometry(1, 1);
const materials = new Map<number, THREE.MeshBasicMaterial>();

function material(color: number): THREE.MeshBasicMaterial {
  let m = materials.get(color);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ color });
    materials.set(color, m);
  }
  return m;
}

/** A solid colored rectangle, centered on (x, y). Higher z draws in front. */
export function quad(color: number, w: number, h: number, x = 0, y = 0, z = 0): THREE.Mesh {
  const mesh = new THREE.Mesh(UNIT_QUAD, material(color));
  mesh.scale.set(w, h, 1);
  mesh.position.set(x, y, z);
  return mesh;
}

/** Anything that moves and collides. w/h is the hitbox, centered on the position. */
export class Entity {
  alive = true;

  constructor(readonly obj: THREE.Object3D, public w: number, public h: number) {}

  get x(): number { return this.obj.position.x; }
  set x(v: number) { this.obj.position.x = v; }
  get y(): number { return this.obj.position.y; }
  set y(v: number) { this.obj.position.y = v; }

  update(_dt: number): void {}
}

/** Removes dead entities from the scene and returns the living ones. */
export function sweep<T extends Entity>(list: T[]): T[] {
  return list.filter((e) => {
    if (!e.alive) e.obj.removeFromParent();
    return e.alive;
  });
}
