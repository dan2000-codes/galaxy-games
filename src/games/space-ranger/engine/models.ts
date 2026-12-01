/**
 * Meshes built from three.js primitives (no model files). Every ship's nose points down -Z,
 * matching three's lookAt convention, so "forward" is always (0, 0, -1) in local space.
 */
import * as THREE from 'three';
import type { PlanetInfo } from '../logic/galaxy';
import { atmosphereColor, glowTexture, planetTexture, ringTexture } from './textures';

export function glowSprite(color: THREE.ColorRepresentation, size: number, opacity = 1) {
  const s = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: glowTexture(), color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity }),
  );
  s.scale.setScalar(size);
  return s;
}

const std = (color: number, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, metalness: 0.45, roughness: 0.4, flatShading: true, ...extra });

function part(geo: THREE.BufferGeometry, mat: THREE.Material, pos: [number, number, number], rot: [number, number, number] = [0, 0, 0], scale?: [number, number, number]) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(...pos);
  m.rotation.set(...rot);
  if (scale) m.scale.set(...scale);
  return m;
}

export interface ShipModel {
  group: THREE.Group;
  engines: THREE.Sprite[];
}

/** The player's ranger ship: white and teal, twin engines. ~11 units long. */
export function createPlayerShip(): ShipModel {
  const g = new THREE.Group();
  const body = std(0xdfe8f2);
  const accent = std(0x2fd6c8, { emissive: 0x0c4a44 });
  const dark = std(0x1d2533);
  const glass = std(0x0a1a3a, { emissive: 0x1a4a8a, metalness: 0.9, roughness: 0.1 });
  // Cone points +Y by default; -90° about X turns it to point -Z.
  g.add(part(new THREE.ConeGeometry(1.5, 9, 6), body, [0, 0, -2.5], [-Math.PI / 2, 0, 0]));
  g.add(part(new THREE.BoxGeometry(3, 1.3, 4.2), dark, [0, 0, 3.6]));
  g.add(part(new THREE.SphereGeometry(0.85, 10, 8), glass, [0, 0.75, -1.2], [0, 0, 0], [1, 0.6, 2.1]));
  for (const s of [-1, 1]) {
    g.add(part(new THREE.BoxGeometry(5.2, 0.25, 3), body, [s * 3.6, -0.2, 2.6], [0, s * 0.35, 0]));
    g.add(part(new THREE.BoxGeometry(0.4, 1.4, 2.4), accent, [s * 6, 0.3, 3.4]));
    g.add(part(new THREE.CylinderGeometry(0.55, 0.7, 2.4, 8), dark, [s * 1.1, 0, 5.8], [Math.PI / 2, 0, 0]));
    g.add(part(new THREE.BoxGeometry(0.25, 0.25, 2.2), accent, [s * 4.3, -0.1, -0.4]));
  }
  const engines = [-1, 1].map((s) => {
    const e = glowSprite(0x6ff8ff, 4);
    e.position.set(s * 1.1, 0, 7.2);
    g.add(e);
    return e;
  });
  return { group: g, engines };
}

/** Pirate raider: dark red, forward-swept wings, spikes. */
export function createPirateShip(): ShipModel {
  const g = new THREE.Group();
  const hull = std(0x5a1a1f, { roughness: 0.6 });
  const trim = std(0x22181c);
  const glow = std(0xff3d3d, { emissive: 0xaa1010 });
  g.add(part(new THREE.OctahedronGeometry(1, 0), hull, [0, 0, 0], [0, 0, 0], [1.8, 0.9, 5.5]));
  for (const s of [-1, 1]) {
    g.add(part(new THREE.BoxGeometry(7, 0.3, 2.2), trim, [s * 4, 0, 1.2], [0, -s * 0.45, 0]));
    g.add(part(new THREE.ConeGeometry(0.4, 3.5, 4), hull, [s * 7.2, 0, -0.8], [-Math.PI / 2, 0, 0]));
    g.add(part(new THREE.BoxGeometry(0.3, 1.8, 1.6), glow, [s * 1.4, 0.8, 2.5]));
  }
  const e = glowSprite(0xff5040, 5);
  e.position.set(0, 0, 5.6);
  g.add(e);
  return { group: g, engines: [e] };
}

export interface StationModel {
  group: THREE.Group;
  spinner: THREE.Group;
  lights: THREE.Sprite[];
}

/** Orbital station: hub with a glowing docking bay facing +Z, a spinning ring, blinking lights. */
export function createStation(): StationModel {
  const group = new THREE.Group();
  const spinner = new THREE.Group();
  group.add(spinner);
  const metal = std(0x9aa6b8, { metalness: 0.6, roughness: 0.35 });
  const dark = std(0x2a3240);
  const hub = part(new THREE.CylinderGeometry(55, 70, 150, 16), metal, [0, 0, 0], [Math.PI / 2, 0, 0]);
  spinner.add(hub);
  spinner.add(part(new THREE.TorusGeometry(260, 20, 10, 48), metal, [0, 0, 0]));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    spinner.add(part(new THREE.BoxGeometry(200, 12, 12), dark, [Math.cos(a) * 155, Math.sin(a) * 155, 0], [0, 0, a]));
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    spinner.add(part(new THREE.BoxGeometry(40, 30, 50), dark, [Math.cos(a) * 260, Math.sin(a) * 260, 0], [0, 0, a]));
  }
  // Docking bay: a bright green portal on the front of the hub (doesn't spin, so it reads clearly).
  const bay = part(
    new THREE.PlaneGeometry(70, 40),
    new THREE.MeshBasicMaterial({ color: 0x3dff9a, transparent: true, opacity: 0.85 }),
    [0, 0, 76],
  );
  group.add(bay);
  const bayGlow = glowSprite(0x3dff9a, 220, 0.5);
  bayGlow.position.set(0, 0, 80);
  group.add(bayGlow);
  const lights: THREE.Sprite[] = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const l = glowSprite(i % 2 ? 0xff4040 : 0x40ff80, 40);
    l.position.set(Math.cos(a) * 285, Math.sin(a) * 285, 0);
    spinner.add(l);
    lights.push(l);
  }
  return { group, spinner, lights };
}

const ATMOS_VERT = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_vertex>
  varying vec3 vN; varying vec3 vV;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vN = normalize(normalMatrix * normal);
    vV = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
    #include <logdepthbuf_vertex>
  }`;
const ATMOS_FRAG = /* glsl */ `
  #include <logdepthbuf_pars_fragment>
  uniform vec3 color; uniform float strength;
  varying vec3 vN; varying vec3 vV;
  void main() {
    #include <logdepthbuf_fragment>
    float f = pow(1.0 - max(dot(vN, vV), 0.0), 3.0) * strength;
    gl_FragColor = vec4(color * f, f);
  }`;

/** A textured planet with an atmosphere rim and (sometimes) rings. */
export function createPlanet(info: PlanetInfo): THREE.Group {
  const g = new THREE.Group();
  const { map, emissive } = planetTexture(info);
  const mat = new THREE.MeshStandardMaterial({ map, roughness: 0.95, metalness: 0 });
  if (emissive) {
    mat.emissiveMap = emissive;
    mat.emissive = new THREE.Color(0xffffff);
    mat.emissiveIntensity = 1.2;
  }
  const sphere = new THREE.Mesh(new THREE.SphereGeometry(info.radius, 64, 48), mat);
  g.add(sphere);
  const atmos = new THREE.Mesh(
    new THREE.SphereGeometry(info.radius * 1.03, 48, 32),
    new THREE.ShaderMaterial({
      vertexShader: ATMOS_VERT,
      fragmentShader: ATMOS_FRAG,
      uniforms: { color: { value: atmosphereColor(info) }, strength: { value: info.kind === 'rocky' ? 0.5 : 1.1 } },
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    }),
  );
  g.add(atmos);
  if (info.ringed) {
    const inner = info.radius * 1.4, outer = info.radius * 2.3;
    const geo = new THREE.RingGeometry(inner, outer, 128, 1);
    // RingGeometry's UVs are planar; remap u to the radius so the 1D band texture wraps around.
    const pos = geo.attributes.position!;
    const uv = geo.attributes.uv!;
    for (let i = 0; i < pos.count; i++) {
      const rr = Math.hypot(pos.getX(i), pos.getY(i));
      uv.setXY(i, (rr - inner) / (outer - inner), 0.5);
    }
    const ring = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({ map: ringTexture(info.seed), transparent: true, side: THREE.DoubleSide, depthWrite: false, roughness: 1 }),
    );
    ring.rotation.set(-Math.PI / 2 + 0.35, 0.2, 0);
    g.add(ring);
  }
  sphere.rotation.z = 0.25;
  return g;
}

/** Distant sun: bright disc plus layered glow. */
export function createSun(color: THREE.ColorRepresentation): THREE.Group {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.SphereGeometry(3500, 32, 16), new THREE.MeshBasicMaterial({ color })));
  g.add(glowSprite(color, 26000, 0.9));
  g.add(glowSprite(0xffffff, 9000, 0.8));
  return g;
}

/** Background stars as screen-sized points on a huge sphere (follows the camera). */
export function createStars(count = 5000, radius = 140000): THREE.Points {
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const v = new THREE.Vector3().randomDirection().multiplyScalar(radius);
    pos.set([v.x, v.y, v.z], i * 3);
    c.setHSL(0.55 + Math.random() * 0.15, 0.3, 0.6 + Math.random() * 0.4);
    if (Math.random() < 0.1) c.setHSL(0.08, 0.6, 0.75);
    col.set([c.r, c.g, c.b], i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return new THREE.Points(geo, new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, vertexColors: true, depthWrite: false }));
}
