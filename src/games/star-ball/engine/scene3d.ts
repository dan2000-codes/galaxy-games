/**
 * The machine in 3D (three.js): the painted playfield, neon-topped walls, planet bumpers, flippers,
 * slingshots, targets, the spinner, the black-hole vortex, the two ramps, chrome balls and the
 * playfield lights, seen in perspective from the player's end, with bloom on everything neon.
 *
 * Table coordinates (x, y on the 500×960 virtual table; y toward the player) map to world space as
 * X = x - 250, Z = y - 540, and height is world Y.
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ARROW, ART_H, ART_TOP, paintPlayfield, starPath } from './art';
import { BALL_R, FLIPPER, H, PLUNGER, RAMP, W } from './constants';
import type { Game } from './Game';
import type { Insert, Table } from './table';

const X = (x: number) => x - 250;
const Z = (y: number) => y - 540;
const v3 = (x: number, y: number, h: number) => new THREE.Vector3(X(x), h, Z(y));
/** A colour pushed past white so it blooms. */
const hot = (hex: string, k = 2) => new THREE.Color(hex).multiplyScalar(k);
const neon = (hex: string, k = 1.05) => new THREE.MeshBasicMaterial({ color: hot(hex, k), toneMapped: false });
const MAX_BALLS = 5;
const TRAIL = 10;

function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.3, 'rgba(255,255,255,0.45)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

function shadowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(0,0,0,0.75)');
  gr.addColorStop(0.5, 'rgba(0,0,0,0.35)');
  gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/** Banded gas-giant texture for a planet bumper. */
function planetTexture(color: string, seed: number) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d')!;
  const base = new THREE.Color(color);
  for (let y = 0; y < 128; y += 4) {
    const k = 0.55 + 0.45 * Math.sin(y * 0.11 + seed) * Math.sin(y * 0.031 + seed * 2);
    const col = base.clone().multiplyScalar(0.5 + k * 0.7);
    g.fillStyle = `#${col.getHexString()}`;
    g.fillRect(0, y, 256, 4);
  }
  // a storm spot
  g.fillStyle = 'rgba(255,255,255,0.35)';
  g.beginPath();
  g.ellipse(80 + seed * 30, 70, 18, 8, 0, 0, Math.PI * 2);
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Swirling accretion disc for the black hole (drawn flat; the mesh spins it). */
function swirlTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.translate(128, 128);
  const cols = ['#ff9a3d', '#ff4fd8', '#ffdd33', '#9d8cff', '#ffffff'];
  for (let i = 0; i < 2600; i++) {
    const arm = i % 4;
    const t = Math.random();
    const r = 36 + t * 92;
    const a = t * 5 + (arm * Math.PI) / 2 + (Math.random() - 0.5) * 0.5;
    g.fillStyle = cols[i % cols.length]!;
    g.globalAlpha = 0.25 + Math.random() * 0.5;
    g.fillRect(Math.cos(a) * r, Math.sin(a) * r, 2.2, 2.2);
  }
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'destination-in';
  const m = g.createRadialGradient(0, 0, 0, 0, 0, 128);
  m.addColorStop(0, 'rgba(0,0,0,0)');
  m.addColorStop(0.27, 'rgba(0,0,0,0)');
  m.addColorStop(0.36, 'rgba(0,0,0,1)');
  m.addColorStop(0.7, 'rgba(0,0,0,0.7)');
  m.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = m;
  g.fillRect(-128, -128, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** A shape on the table: shape coordinates are table-relative (x right, y toward the player). */
function tableShape(points: [number, number][]) {
  const s = new THREE.Shape();
  points.forEach(([x, y], i) => (i ? s.lineTo(x, -y) : s.moveTo(x, -y)));
  s.closePath();
  return s;
}

export class Scene3D {
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(32, W / H, 1, 8000);
  /**
   * Seen from high above the player's end: steep enough that the whole table fits a portrait
   * screen under the backbox (its top edge lands just below the display, the flippers near the
   * bottom), with enough tilt that ramps, bumpers and walls stand up off the table.
   */
  camPos = new THREE.Vector3(0, 1500, 720);
  camTarget = new THREE.Vector3(0, 0, -70);
  /** Shifts the picture up (in virtual px) so the table starts right under the backbox. */
  viewShift = 78;
  private disposables: { dispose(): void }[] = [];

  private bumpers: { planet: THREE.Mesh; mat: THREE.MeshStandardMaterial; ring: THREE.Mesh; light: THREE.PointLight }[] = [];
  private slingRubbers: THREE.MeshStandardMaterial[] = [];
  private flippers: { group: THREE.Group; mat: THREE.MeshStandardMaterial }[] = [];
  private drops: THREE.Mesh[] = [];
  private warps: { mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial }[] = [];
  private spinner!: THREE.Mesh;
  private plunger!: THREE.Group;
  private springRings: THREE.Mesh[] = [];
  private hole!: { a: THREE.Mesh; b: THREE.Mesh; mat: THREE.MeshBasicMaterial; ring: THREE.MeshBasicMaterial; light: THREE.PointLight };
  private inserts = new Map<string, THREE.MeshBasicMaterial>();
  private constLines!: THREE.MeshBasicMaterial;
  private rim!: THREE.MeshBasicMaterial;
  private rimBase = hot('#5ff3f0', 1.05);
  private balls: { mesh: THREE.Mesh; shadow: THREE.Mesh; trail: THREE.Sprite[] }[] = [];
  private v = new THREE.Vector3();

  constructor(
    canvas: HTMLCanvasElement,
    private readonly table: Table,
  ) {
    const r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 0.9;
    r.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer = r;
    const pm = new THREE.PMREMGenerator(r);
    const env = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
    this.scene.environment = env;
    this.scene.environmentIntensity = 0.35;
    this.scene.background = new THREE.Color('#04030c');
    this.disposables.push(env);

    this.composer = new EffectComposer(r);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    // A soft, tight glow on the brightest neon only; the painted playfield stays crisp.
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 512), 0.28, 0.2, 1.0);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camTarget);
    this.build();
    // Compile every shader now (three.js otherwise compiles each the first time it's drawn, which
    // made the game hitch for a moment when the first ball appeared).
    const hidden: THREE.Object3D[] = [];
    this.scene.traverse((o) => {
      if (!o.visible) {
        hidden.push(o);
        o.visible = true;
      }
    });
    r.compile(this.scene, this.camera);
    hidden.forEach((o) => (o.visible = false));
  }

  resize(cssW: number, cssH: number, dpr: number) {
    const pr = Math.min(dpr, 1.5);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(cssW, cssH, false);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(cssW, cssH);
    this.bloom.resolution.set((cssW * pr) / 2, (cssH * pr) / 2);
    this.camera.aspect = cssW / cssH;
    this.camera.setViewOffset(W, H, 0, this.viewShift, W, H);
    this.camera.updateProjectionMatrix();
  }

  /** Table point → virtual screen point, and how many screen units one table unit is there. */
  project(x: number, y: number, h: number): [number, number, number] {
    const v = this.v.set(X(x), h, Z(y));
    const d = v.distanceTo(this.camera.position);
    v.project(this.camera);
    const k = H / 2 / (Math.tan((this.camera.fov * Math.PI) / 360) * d);
    return [((v.x + 1) / 2) * W, ((1 - v.y) / 2) * H, k];
  }

  dispose() {
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
      for (const mat of mats) {
        for (const v of Object.values(mat)) if (v instanceof THREE.Texture) v.dispose();
        mat.dispose();
      }
    });
    this.disposables.forEach((d) => d.dispose());
    this.composer.dispose();
    this.renderer.dispose();
  }

  // ================================================================== building

  private add<T extends THREE.Object3D>(o: T): T {
    this.scene.add(o);
    return o;
  }

  private build() {
    const T = this.table;
    const s = this.scene;

    // lights
    s.add(new THREE.AmbientLight('#6070b0', 0.5));
    const key = new THREE.DirectionalLight('#ffffff', 1.4);
    key.position.set(-180, 600, 380);
    s.add(key);
    const rimLight = new THREE.DirectionalLight('#ff4fd8', 0.7);
    rimLight.position.set(320, 260, -500);
    s.add(rimLight);
    const fill = new THREE.DirectionalLight('#5ff3f0', 0.35);
    fill.position.set(-300, 200, 600);
    s.add(fill);

    // stars all around
    const sp: number[] = [];
    for (let i = 0; i < 1600; i++) {
      const a = Math.random() * Math.PI * 2;
      const e = Math.random() * 1.2 - 0.2;
      sp.push(Math.cos(a) * Math.cos(e) * 3000, Math.sin(e) * 3000, Math.sin(a) * Math.cos(e) * 3000 - 600);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    s.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: '#c8d4ff', size: 2.2, sizeAttenuation: false })));

    // the playfield
    const tex = new THREE.CanvasTexture(paintPlayfield(T, 2.4));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const field = new THREE.Mesh(
      new THREE.PlaneGeometry(W, ART_H),
      new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: '#ffffff', emissiveIntensity: 0.3, roughness: 0.5, metalness: 0.05, envMapIntensity: 0.15 }),
    );
    field.rotation.x = -Math.PI / 2;
    field.position.set(X(W / 2), 0, Z(ART_TOP + ART_H / 2));
    s.add(field);

    // cabinet side rails
    const railMat = new THREE.MeshStandardMaterial({ color: '#1a1530', metalness: 0.8, roughness: 0.3 });
    for (const x of [8, W - 8]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(16, 36, ART_H + 40), railMat);
      rail.position.set(X(x), 18, Z(ART_TOP + ART_H / 2));
      s.add(rail);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(2, 2, ART_H + 40), neon('#ff4fd8'));
      strip.position.set(X(x) + (x < W / 2 ? 8 : -8), 36, Z(ART_TOP + ART_H / 2));
      s.add(strip);
    }

    // walls: dark bodies with a neon tube along the top
    const wallMat = new THREE.MeshStandardMaterial({ color: '#141026', metalness: 0.7, roughness: 0.3 });
    T.walls.forEach((w, k) => {
      const h = k === 0 ? 26 : 16;
      const boxes: THREE.BufferGeometry[] = [];
      for (let i = 0; i < w.points.length - 1; i++) {
        const [ax, ay] = w.points[i]!;
        const [bx, by] = w.points[i + 1]!;
        const len = Math.hypot(bx - ax, by - ay);
        const box = new THREE.BoxGeometry(len + 4, h, 5);
        const m = new THREE.Matrix4().makeRotationY(-Math.atan2(by - ay, bx - ax));
        m.setPosition(X((ax + bx) / 2), h / 2, Z((ay + by) / 2));
        box.applyMatrix4(m);
        boxes.push(box);
      }
      s.add(new THREE.Mesh(mergeGeometries(boxes), wallMat));
      const tube = this.tube(w.points.map(([x, y]) => v3(x, y, h + 1)), 1.7, k === 0 ? null : neon(w.color));
      if (k === 0) this.rim = tube.material as THREE.MeshBasicMaterial;
    });
    // the plunger gate
    const gate = T.gate;
    const glen = Math.hypot(gate.bx - gate.ax, gate.by - gate.ay);
    const gm = new THREE.Mesh(new THREE.BoxGeometry(glen, 3, 2), new THREE.MeshStandardMaterial({ color: '#d8e0f0', metalness: 0.8, roughness: 0.2 }));
    gm.rotation.y = -Math.atan2(gate.by - gate.ay, gate.bx - gate.ax);
    gm.position.set(X((gate.ax + gate.bx) / 2), 14, Z((gate.ay + gate.by) / 2));
    s.add(gm);

    // posts: white rubber-capped pins
    const postMat = new THREE.MeshStandardMaterial({ color: '#e8ecf8', roughness: 0.4, metalness: 0.2, emissive: '#9d8cff', emissiveIntensity: 0.15 });
    for (const p of T.posts) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(p.r, p.r, 18, 16), postMat);
      m.position.set(X(p.x), 9, Z(p.y));
      s.add(m);
    }

    this.buildBumpers();
    this.buildSlings();
    this.buildFlippers();
    this.buildTargets();
    this.buildBlackHole();
    this.buildRamps();
    this.buildPlunger();
    this.buildInserts();
    this.buildBalls();

    // aprons
    const apronMat = new THREE.MeshStandardMaterial({ color: '#1c2240', metalness: 0.7, roughness: 0.35 });
    for (const side of [-1, 1]) {
      const pts: [number, number][] = [[20, H], [20, 878], [136, 878], [176, H]];
      const shape = tableShape(side < 0 ? pts : pts.map(([x, y]) => [466 - x, y] as [number, number]).reverse());
      const geo = new THREE.ExtrudeGeometry(shape, { depth: 10, bevelEnabled: false });
      const m = new THREE.Mesh(geo, apronMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(-250, 0, -540);
      s.add(m);
      const edge = side < 0 ? [[20, 878], [136, 878], [176, H]] : [[446, 878], [330, 878], [290, H]];
      this.tube(edge.map(([x, y]) => v3(x!, y!, 10.5)), 1.2, neon(side < 0 ? '#5ff3f0' : '#ff4fd8'));
    }
  }

  private tube(points: THREE.Vector3[], radius: number, mat: THREE.Material | null) {
    const path = new THREE.CurvePath<THREE.Vector3>();
    for (let i = 0; i < points.length - 1; i++) path.add(new THREE.LineCurve3(points[i]!, points[i + 1]!));
    const geo = new THREE.TubeGeometry(path, Math.max(8, points.length * 4), radius, 6, false);
    return this.add(new THREE.Mesh(geo, mat ?? neon('#5ff3f0')));
  }

  private buildBumpers() {
    this.table.bumpers.forEach((b, k) => {
      const g = new THREE.Group();
      g.position.set(X(b.x), 0, Z(b.y));
      const skirt = new THREE.Mesh(new THREE.CylinderGeometry(b.r + 6, b.r + 9, 10, 40), new THREE.MeshStandardMaterial({ color: '#0e0c1e', metalness: 0.8, roughness: 0.3 }));
      skirt.position.y = 5;
      g.add(skirt);
      const skirtRing = new THREE.Mesh(new THREE.TorusGeometry(b.r + 6.5, 1.3, 8, 48), neon(b.glow));
      skirtRing.rotation.x = Math.PI / 2;
      skirtRing.position.y = 10.5;
      g.add(skirtRing);
      const mat = new THREE.MeshStandardMaterial({ map: planetTexture(b.color, k * 1.7), emissive: b.color, emissiveIntensity: 0.12, roughness: 0.55, metalness: 0.05 });
      const pr = b.r * 0.8;
      const planet = new THREE.Mesh(new THREE.SphereGeometry(pr, 40, 24), mat);
      planet.position.y = 12 + pr;
      planet.rotation.z = 0.3;
      g.add(planet);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(pr * 1.55, 1.1, 8, 64), neon(b.glow));
      ring.position.y = planet.position.y;
      ring.rotation.set(Math.PI / 2 - 0.45, 0.25 * (k - 1), 0);
      g.add(ring);
      const light = new THREE.PointLight(b.glow, 0, 260, 2);
      light.position.y = 50;
      g.add(light);
      this.add(g);
      this.bumpers.push({ planet, mat, ring, light });
    });
  }

  private buildSlings() {
    const body = new THREE.MeshStandardMaterial({ color: '#2a0f3a', metalness: 0.6, roughness: 0.3, emissive: '#3a0f4a', emissiveIntensity: 0.4 });
    for (const sl of this.table.slings) {
      const shape = tableShape([sl.a, sl.b, sl.c].map(([x, y]) => [X(x), Z(y)] as [number, number]));
      const m = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 14, bevelEnabled: false }), body);
      m.rotation.x = -Math.PI / 2;
      this.add(m);
      this.tube([sl.a, sl.b, sl.c, sl.a].map(([x, y]) => v3(x, y, 14.5)), 1.2, neon('#ff4fd8'));
      const rub = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.5, emissive: '#ff4fd8', emissiveIntensity: 0 });
      this.tube([v3(sl.a[0], sl.a[1], 7), v3(sl.c[0], sl.c[1], 7)], 2.8, rub);
      this.slingRubbers.push(rub);
    }
  }

  private buildFlippers() {
    const { length: L, r1, r2 } = FLIPPER;
    const shape = new THREE.Shape();
    shape.moveTo(0, r1);
    shape.lineTo(L, r2);
    shape.absarc(L, 0, r2, Math.PI / 2, -Math.PI / 2, true);
    shape.lineTo(0, -r1);
    shape.absarc(0, 0, r1, -Math.PI / 2, Math.PI / 2, true);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 11, bevelEnabled: true, bevelSize: 1.5, bevelThickness: 1.5, bevelSegments: 2, curveSegments: 16 });
    for (const f of this.table.flippers) {
      const mat = new THREE.MeshStandardMaterial({ color: '#8e96b4', metalness: 0.5, roughness: 0.3, envMapIntensity: 0.5, emissive: '#ff4fd8', emissiveIntensity: 0.1 });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = 1.5;
      const group = new THREE.Group();
      group.position.set(X(f.px), 0, Z(f.py));
      group.add(mesh);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, 16, 12), new THREE.MeshStandardMaterial({ color: '#20243a', metalness: 0.9, roughness: 0.2 }));
      cap.position.y = 8;
      group.add(cap);
      this.add(group);
      this.flippers.push({ group, mat });
    }
  }

  private buildTargets() {
    const T = this.table;
    for (const d of T.drops) {
      const len = d.by - d.ay;
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(7, 22, len - 2),
        new THREE.MeshStandardMaterial({ color: '#ff4fd8', emissive: '#ff4fd8', emissiveIntensity: 0.9, metalness: 0.2, roughness: 0.3 }),
      );
      m.position.set(X(d.ax + 3.5), 11, Z((d.ay + d.by) / 2));
      this.drops.push(this.add(m));
    }
    for (const d of T.warps) {
      const len = d.by - d.ay;
      const mat = new THREE.MeshStandardMaterial({ color: '#1a5a6a', emissive: '#5ff3f0', emissiveIntensity: 0.15, metalness: 0.3, roughness: 0.3 });
      const m = new THREE.Mesh(new THREE.BoxGeometry(7, 24, len - 2), mat);
      m.position.set(X(d.ax - 3.5), 12, Z((d.ay + d.by) / 2));
      this.warps.push({ mesh: this.add(m), mat });
    }
    const sp = T.spinner;
    const postMat = new THREE.MeshStandardMaterial({ color: '#8a94ac', metalness: 0.9, roughness: 0.2 });
    for (const x of [sp.ax, sp.bx]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 1.8, 28, 8), postMat);
      p.position.set(X(x), 14, Z(sp.ay));
      this.add(p);
    }
    this.spinner = this.add(
      new THREE.Mesh(
        new THREE.BoxGeometry(sp.bx - sp.ax - 2, 16, 1.6),
        new THREE.MeshStandardMaterial({ color: '#e8ecf8', metalness: 0.9, roughness: 0.15, emissive: '#ffdd33', emissiveIntensity: 0.25 }),
      ),
    );
    this.spinner.position.set(X((sp.ax + sp.bx) / 2), 16, Z(sp.ay));
  }

  private buildBlackHole() {
    const h = this.table.hole;
    const tex = swirlTexture();
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, color: hot('#ffffff', 0.9) });
    const disc = (r: number, y: number) => {
      const m = new THREE.Mesh(new THREE.CircleGeometry(r, 64), mat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(X(h.x), y, Z(h.y));
      return this.add(m);
    };
    const a = disc(48, 0.6);
    const b = disc(36, 0.9);
    const horizon = new THREE.Mesh(new THREE.CircleGeometry(15, 40), new THREE.MeshBasicMaterial({ color: '#000000' }));
    horizon.rotation.x = -Math.PI / 2;
    horizon.position.set(X(h.x), 1.2, Z(h.y));
    this.add(horizon);
    const ringMat = new THREE.MeshBasicMaterial({ color: hot('#d8c8ff', 0.9), toneMapped: false, transparent: true });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(16.5, 0.9, 8, 64), ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(X(h.x), 1.4, Z(h.y));
    this.add(ring);
    const light = new THREE.PointLight('#9d8cff', 800, 220, 2);
    light.position.set(X(h.x), 30, Z(h.y));
    this.add(light);
    this.hole = { a, b, mat, ring: ringMat, light };
  }

  private buildRamps() {
    for (const ramp of this.table.ramps) {
      const p = ramp.path;
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i < p.x.length; i += 2) pts.push(v3(p.x[i]!, p.y[i]!, p.z[i]!));
      const last = p.x.length - 1;
      pts.push(v3(p.x[last]!, p.y[last]!, p.z[last]!));
      const hw = RAMP.halfWidth;
      const left: THREE.Vector3[] = [];
      const right: THREE.Vector3[] = [];
      pts.forEach((q, i) => {
        const a = pts[Math.max(0, i - 1)]!;
        const b = pts[Math.min(pts.length - 1, i + 1)]!;
        const t = new THREE.Vector3(b.x - a.x, 0, b.z - a.z).normalize();
        const n = new THREE.Vector3(-t.z, 0, t.x);
        left.push(q.clone().addScaledVector(n, hw).setY(q.y + 1));
        right.push(q.clone().addScaledVector(n, -hw).setY(q.y + 1));
      });
      // floor and low side walls: tinted glass
      const ribbon = (l: THREE.Vector3[], r: THREE.Vector3[]) => {
        const pos: number[] = [];
        const idx: number[] = [];
        l.forEach((a, i) => {
          const b = r[i]!;
          pos.push(a.x, a.y, a.z, b.x, b.y, b.z);
          if (i) {
            const k = i * 2;
            idx.push(k - 2, k - 1, k, k - 1, k + 1, k);
          }
        });
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setIndex(idx);
        geo.computeVertexNormals();
        return geo;
      };
      const glass = new THREE.MeshStandardMaterial({
        color: ramp.color,
        emissive: ramp.color,
        emissiveIntensity: 0.18,
        transparent: true,
        opacity: 0.26,
        roughness: 0.15,
        metalness: 0.3,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      this.add(new THREE.Mesh(ribbon(left, right), glass));
      const up = (vs: THREE.Vector3[]) => vs.map((v) => v.clone().setY(v.y + 9));
      this.add(new THREE.Mesh(ribbon(left, up(left)), glass));
      this.add(new THREE.Mesh(ribbon(right, up(right)), glass));
      // neon rails
      for (const side of [left, right]) {
        const curve = new THREE.CatmullRomCurve3(up(side));
        this.add(new THREE.Mesh(new THREE.TubeGeometry(curve, side.length * 2, 1.5, 6, false), neon(ramp.color, 1.5)));
      }
      // supports down to the table
      const postMat = new THREE.MeshStandardMaterial({ color: '#5a6280', metalness: 0.9, roughness: 0.25 });
      for (let i = 6; i < pts.length - 4; i += 12) {
        const q = pts[i]!;
        if (q.y < 8) continue;
        const post = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, q.y, 8), postMat);
        post.position.set(q.x, q.y / 2, q.z);
        this.add(post);
      }
      // an arch over the entrance
      const cx = (ramp.mouth.x0 + ramp.mouth.x1) / 2;
      const arch = new THREE.Mesh(new THREE.TorusGeometry(hw + 5, 1.6, 8, 24, Math.PI), neon(ramp.color, 1.6));
      arch.position.set(X(cx), 0, Z(ramp.mouth.y));
      this.add(arch);
    }
  }

  private buildPlunger() {
    const g = new THREE.Group();
    const metal = new THREE.MeshStandardMaterial({ color: '#c8d0e4', metalness: 1, roughness: 0.15 });
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 60, 12), metal);
    rod.rotation.x = Math.PI / 2;
    rod.position.z = 30;
    g.add(rod);
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(8, 8, 8, 20), new THREE.MeshStandardMaterial({ color: '#ff4fd8', metalness: 0.4, roughness: 0.3, emissive: '#ff4fd8', emissiveIntensity: 0.4 }));
    tip.rotation.x = Math.PI / 2;
    g.add(tip);
    g.position.set(X(PLUNGER.x), 9, Z(PLUNGER.rest + 16));
    this.plunger = this.add(g);
    for (let i = 0; i < 6; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(6, 0.8, 6, 16), metal);
      ring.position.set(X(PLUNGER.x), 9, 0);
      this.springRings.push(this.add(ring));
    }
  }

  private buildInserts() {
    for (const ins of this.table.inserts) this.inserts.set(ins.id, this.insertMesh(ins));
    // the constellation figure, which lights up when completed
    const pts = this.table.constellation;
    this.constLines = new THREE.MeshBasicMaterial({ color: hot('#ff4fd8', 1.1), toneMapped: false, transparent: true, opacity: 0, depthWrite: false });
    this.tube(pts.map(([x, y]) => v3(x, y, 0.5)), 1, this.constLines);
  }

  private insertMesh(ins: Insert) {
    let geo: THREE.BufferGeometry;
    if (ins.shape === 'circle') geo = new THREE.CircleGeometry(ins.r, 32);
    else {
      const path = new THREE.Path();
      if (ins.shape === 'star') starPath(path as unknown as Path2D, 0, 0, ins.r);
      const pts: [number, number][] =
        ins.shape === 'star'
          ? (path.getPoints() as THREE.Vector2[]).map((p) => [p.x, p.y] as [number, number])
          : ARROW.map(([x, y]) => {
              const a = ins.rot ?? 0;
              return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)] as [number, number];
            });
      geo = new THREE.ShapeGeometry(tableShape(pts));
    }
    const mat = new THREE.MeshBasicMaterial({ color: hot(ins.color, 1.15), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const m = new THREE.Mesh(geo, mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(X(ins.x), 0.4, Z(ins.y));
    this.add(m);
    return mat;
  }

  private buildBalls() {
    const ballGeo = new THREE.SphereGeometry(BALL_R, 32, 24);
    const glow = glowTexture();
    const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false });
    for (let i = 0; i < MAX_BALLS; i++) {
      const mesh = this.add(new THREE.Mesh(ballGeo, new THREE.MeshStandardMaterial({ color: '#ffffff', metalness: 1, roughness: 0.08, envMapIntensity: 1.6 })));
      const shadow = this.add(new THREE.Mesh(new THREE.PlaneGeometry(34, 34), shadowMat));
      shadow.rotation.x = -Math.PI / 2;
      const trail: THREE.Sprite[] = [];
      for (let k = 0; k < TRAIL; k++) {
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false }));
        trail.push(this.add(sp));
      }
      mesh.visible = shadow.visible = false;
      trail.forEach((t) => (t.visible = false));
      this.balls.push({ mesh, shadow, trail });
    }
  }

  // ================================================================== per frame

  render(g: Game) {
    const T = this.table;
    const r = g.rules;
    const t = g.t;

    // camera, with a little shake
    const off = g.fx.offset();
    this.camera.position.set(this.camPos.x + off.x * 0.8, this.camPos.y + off.y * 0.5, this.camPos.z);
    this.camera.lookAt(this.camTarget);

    // flippers
    T.flippers.forEach((f, k) => {
      const fl = this.flippers[k]!;
      fl.group.rotation.y = -f.angle;
      fl.mat.emissiveIntensity = r.tilted ? 0 : f.held || g.flipFlash[k]! > 0 ? 0.5 : 0.08;
      fl.mat.emissive.set(r.tilted ? '#ff3030' : '#ff4fd8');
    });

    // bumpers
    const storm = r.storm > 0;
    this.bumpers.forEach((b, k) => {
      const f = g.bumperFlash[k]!;
      b.planet.scale.setScalar(1 + f * 0.14);
      b.planet.rotation.y = t * (0.4 + k * 0.15);
      b.mat.emissiveIntensity = 0.12 + f * 0.8 + (storm ? 0.15 + 0.15 * Math.sin(t * 12 + k) : 0);
      b.light.intensity = f * 3000 + (storm ? 600 : 0);
      b.ring.rotation.z = t * 0.3;
    });
    this.slingRubbers.forEach((m, k) => (m.emissiveIntensity = g.slingFlash[k]! * 3));

    // targets
    this.drops.forEach((m, k) => {
      const a = g.dropAnim[k]!;
      m.position.y = 11 - a * 24;
      m.visible = a < 0.99;
    });
    this.warps.forEach((w, k) => {
      const lit = r.warps[k] || (g.warpFlash > 0 && Math.floor(t * 10) % 2 === 0);
      w.mat.emissiveIntensity = lit ? 2.2 : 0.15;
      w.mat.color.set(lit ? '#9ffcff' : '#1a5a6a');
    });
    this.spinner.rotation.x = g.spinner.angle;

    // black hole
    const hotHole = r.jackpotLit || r.multiball || r.lockLit || r.wizard > 0 || (r.missionReady && !r.mission);
    this.hole.a.rotation.z = t * (1.4 + g.holeGlow * 4);
    this.hole.b.rotation.z = -t * (2.2 + g.holeGlow * 5);
    this.hole.mat.color.copy(hot(r.wizard > 0 ? '#ffffff' : r.multiball || r.jackpotLit ? '#ffe08a' : '#ffffff', 0.85 + g.holeGlow * 0.8 + (hotHole ? 0.25 + 0.2 * Math.sin(t * 6) : 0)));
    this.hole.ring.opacity = 0.6 + 0.4 * Math.sin(t * 4);
    this.hole.light.intensity = 400 + g.holeGlow * 2500 + (hotHole ? 300 * (1 + Math.sin(t * 6)) : 0);

    // plunger
    const pull = g.plunger * 24;
    this.plunger.position.z = Z(PLUNGER.rest + 16 + pull);
    const top = PLUNGER.rest + 20 + pull;
    this.springRings.forEach((ring, k) => {
      ring.position.z = Z(top + ((H - top) * (k + 0.5)) / this.springRings.length);
    });

    // lights
    const lights = insertLights(g);
    for (const [id, mat] of this.inserts) mat.opacity = (lights.get(id) ?? 0) * 0.75;
    this.constLines.opacity = Math.min(1, g.constellationT);
    const mode = r.wizard > 0 ? '#ffffff' : r.multiball ? '#ff4fd8' : r.x2 > 0 ? '#5ff3f0' : r.storm > 0 ? '#ff9a3d' : r.mission ? '#7cff6b' : g.lightShow > 0 ? '#ffdd33' : null;
    if (mode) this.rim.color.copy(hot(mode, 1.05 + 0.15 * Math.sin(t * 4)));
    else this.rim.color.copy(this.rimBase);

    // balls
    this.balls.forEach((bm, i) => {
      const b = g.balls[i];
      const on = !!b;
      bm.mesh.visible = bm.shadow.visible = on;
      bm.trail.forEach((s) => (s.visible = on));
      if (!b) return;
      let scale = 1;
      let sink = 0;
      if (b.captured) {
        scale = Math.max(0.1, b.capR / 22);
        sink = (1 - scale) * 14;
      }
      const z = b.z ?? 0;
      bm.mesh.position.set(X(b.x), z + BALL_R * scale - sink, Z(b.y));
      bm.mesh.scale.setScalar(scale);
      bm.shadow.position.set(X(b.x) + 4 + z * 0.25, (b.ramp ? z - 0.5 : 0) + 0.6, Z(b.y) + 6 + z * 0.3);
      bm.shadow.scale.setScalar(scale * (1 + z * 0.01));
      const speed = Math.hypot(b.vx, b.vy) || Math.abs(b.ramp?.v ?? 0);
      const color = speed > 1500 ? '#ff4fd8' : speed > 800 ? '#ffffff' : '#5ff3f0';
      bm.trail.forEach((s, k) => {
        const p = b.trail[k];
        if (!p) {
          s.visible = false;
          return;
        }
        const f = 1 - k / TRAIL;
        s.position.set(X(p.x), (p.z ?? 0) + BALL_R, Z(p.y));
        s.scale.setScalar(BALL_R * (1.2 + f * 2));
        (s.material as THREE.SpriteMaterial).color.copy(hot(color, 1.2));
        // always a soft halo (so the ball is easy to follow), plus a comet tail at speed
        (s.material as THREE.SpriteMaterial).opacity = f * Math.max(k < 2 ? 0.3 : 0, Math.min(1, speed / 900)) * 0.4;
      });
    });

    this.composer.render();
  }
}

/** How bright each playfield light is right now (0–1), from the game state. */
export function insertLights(g: Game): Map<string, number> {
  const r = g.rules;
  const t = g.t;
  const m = new Map<string, number>();
  const blink = (hz: number) => (Math.floor(t * hz) % 2 === 0 ? 1 : 0);
  const show = g.state === 'attract' || g.lightShow > 0;
  let n = 0;
  const chase = () => (show && Math.floor(t * 14 - n++ * 0.7) % 5 === 0 ? 1 : 0);
  const set = (id: string, v: number) => m.set(id, Math.max(v, chase()));
  const inPlunger = g.balls.some((b) => b.x > 446 && b.y > 700);

  for (let i = 0; i < 4; i++) {
    const skill = inPlunger && g.state === 'play' && r.skillLane === i;
    set(`lane${i}`, r.lanes[i] || (g.laneFlash > 0 && blink(10)) || (skill && blink(5)) ? 1 : 0);
  }
  for (let k = 2; k <= 6; k++) set(`mult${k}`, r.mult >= k ? 1 : 0);
  for (let i = 0; i < 4; i++) {
    let v = r.visited[i] ? 1 : 0;
    if (r.mission?.index === i) v = blink(6);
    else if (r.missionReady && !r.mission && r.missionSel === i) v = blink(2) * 0.9;
    if (r.wizard > 0) v = blink(8);
    set(`planet${i}`, v);
  }
  for (let i = 0; i < 5; i++) set(`star${i}`, r.drops[i] || g.dropDown[i] || g.constellationT > 0 ? 1 : 0);
  set('jackpot', r.jackpotLit || r.multiball || r.wizard > 0 ? blink(4) : 0);
  set('eb', r.extraBallLit ? blink(3) : 0);
  set('x2', r.x2 > 5 ? 1 : r.x2 > 0 ? blink(6) : 0);
  set('lock', r.lockLit ? blink(4) : r.locks > 0 ? 0.45 * r.locks : 0);
  set('mission', r.missionReady && !r.mission ? blink(3) : r.mission ? 1 : 0);
  const orbit = (r.comboT > 0 && blink(5)) || (r.multiball && blink(2)) || (r.mission && r.mission.index === 2 && blink(4));
  set('orbitL', orbit ? 1 : 0);
  set('orbitR', orbit ? 1 : 0);
  const rampHot = (r.comboT > 0 && blink(5)) || (r.multiball && blink(2)) || (r.mission?.index === 0 && blink(4)) || r.wizard > 0;
  const rampV = rampHot ? 1 : r.rampsToLock > 0 && !r.lockLit ? 0.5 : 0;
  set('rampL', rampV);
  set('rampR', rampV);
  set('again', r.extraBalls > 0 ? 1 : g.ballSave > 0 ? blink(4) : 0);
  set('kickback', r.kickback ? 1 : 0);
  return m;
}
