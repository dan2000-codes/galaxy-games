/**
 * The six space objects used as matchable pieces, plus the supernova special.
 *
 * Every object receives `mat`, its own "main surface" material, owned by <Gem/>. Gem drives that
 * material's emissive glow for selection, hints, clears and the shine sweep, so every object
 * flashes the same way. Everything else (moons, rings, flames, lights…) uses shared materials.
 *
 * All textures are drawn procedurally on canvases (no image files) and cached per kind.
 * Each object animates its own details (orbits, flames, swirls) in its own useTick callback.
 */
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { GEMS, GEM_LOOK, VISUAL } from '@/games/gem-cascade/config';
import { useTick } from './sceneTime';
import { boardClipPlane, cosmicTime } from './gemAssets';

const R = VISUAL.gemSize; // ≈ radius of a piece in cell units
const clippingPlanes = [boardClipPlane];
const noRaycast = () => null;

// ------------------------------------------------------------------ helpers

const cache = new Map<string, unknown>();
function cached<T>(key: string, make: () => T): T {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key) as T;
}

function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, srgb = true) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/** CSS colour from a hex, shifted in lightness (-1..1). */
function shade(hex: string, l: number, s = 0) {
  return `#${new THREE.Color(hex).offsetHSL(0, s, l).getHexString()}`;
}

/** Soft blob, drawn three times so the texture wraps horizontally around a sphere. */
function blob(g: CanvasRenderingContext2D, w: number, x: number, y: number, r: number, color: string, alpha: number) {
  for (const dx of [-w, 0, w]) {
    const grad = g.createRadialGradient(x + dx, y, 0, x + dx, y, r);
    grad.addColorStop(0, color);
    grad.addColorStop(1, 'transparent');
    g.globalAlpha = alpha;
    g.fillStyle = grad;
    g.fillRect(x + dx - r, y - r, r * 2, r * 2);
  }
  g.globalAlpha = 1;
}

/** Ring geometry whose UV.x runs from inner (0) to outer (1) edge, for radial ring textures. */
function radialRing(inner: number, outer: number, segments = 96) {
  const geo = new THREE.RingGeometry(inner, outer, segments, 1);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const r = Math.hypot(pos.getX(i), pos.getY(i));
    uv.setXY(i, (r - inner) / (outer - inner), 0.5);
  }
  return geo;
}

// ------------------------------------------------------------------ textures

function rockyTexture(kind: number) {
  return cached(`rocky${kind}`, () =>
    canvasTexture(256, 128, (g) => {
      const base = GEMS[kind].color;
      g.fillStyle = shade(base, -0.12, -0.15);
      g.fillRect(0, 0, 256, 128);
      for (let i = 0; i < 140; i++) {
        const light = Math.random() < 0.5;
        blob(g, 256, Math.random() * 256, Math.random() * 128, 6 + Math.random() * 26, shade(base, light ? 0.12 : -0.25, -0.1), 0.35);
      }
      // Craters: dark floor, bright rim on the lit side.
      for (let i = 0; i < 28; i++) {
        const x = Math.random() * 256;
        const y = 14 + Math.random() * 100;
        const r = 2 + Math.pow(Math.random(), 2) * 10;
        g.fillStyle = 'rgba(0,0,0,0.28)';
        g.beginPath();
        g.ellipse(x, y, r, r * 0.8, 0, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = 'rgba(255,230,210,0.25)';
        g.lineWidth = 1.2;
        g.beginPath();
        g.ellipse(x, y, r, r * 0.8, 0, Math.PI * 0.9, Math.PI * 1.9);
        g.stroke();
      }
      // Polar caps.
      g.fillStyle = 'rgba(255,245,240,0.55)';
      g.fillRect(0, 0, 256, 6);
      g.fillRect(0, 122, 256, 6);
    }),
  );
}

function gasBandTexture(kind: number) {
  return cached(`bands${kind}`, () =>
    canvasTexture(256, 128, (g) => {
      const base = GEMS[kind].color;
      let y = 0;
      while (y < 128) {
        const h = 3 + Math.random() * 12;
        g.fillStyle = shade(base, (Math.random() - 0.5) * 0.35, -0.1);
        g.fillRect(0, y, 256, h + 1);
        y += h;
      }
      for (let i = 0; i < 60; i++) {
        blob(g, 256, Math.random() * 256, Math.random() * 128, 4 + Math.random() * 14, shade(base, 0.2), 0.25);
      }
      // A great storm.
      blob(g, 256, 170, 78, 12, shade(base, 0.35, 0.1), 0.8);
    }),
  );
}

function sunSurfaceTexture(key: string, color: string) {
  return cached(`sun${key}`, () =>
    canvasTexture(256, 128, (g) => {
      g.fillStyle = shade(color, 0.05);
      g.fillRect(0, 0, 256, 128);
      for (let i = 0; i < 260; i++) {
        const hot = Math.random() < 0.55;
        blob(g, 256, Math.random() * 256, Math.random() * 128, 3 + Math.random() * 10, hot ? '#fff6d8' : shade(color, -0.25), 0.4);
      }
    }),
  );
}

function ringBandTexture(kind: number) {
  return cached(`ringtex${kind}`, () =>
    canvasTexture(256, 4, (g) => {
      for (let x = 0; x < 256; x++) {
        const edge = Math.min(1, x / 18, (256 - x) / 18);
        const gap = x > 150 && x < 165 ? 0.1 : 1; // a dark gap in the ring
        const a = (0.35 + Math.random() * 0.55) * edge * gap;
        g.fillStyle = `rgba(255,255,255,${a})`;
        g.fillRect(x, 0, 1, 4);
      }
    }),
  );
}

function coronaTexture() {
  return cached('corona', () =>
    canvasTexture(256, 256, (g) => {
      const c = 128;
      const glow = g.createRadialGradient(c, c, 20, c, c, 120);
      glow.addColorStop(0, 'rgba(255,255,255,0.9)');
      glow.addColorStop(0.35, 'rgba(255,255,255,0.25)');
      glow.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = glow;
      g.fillRect(0, 0, 256, 256);
      // Flame-like rays of varying length.
      g.translate(c, c);
      for (let i = 0; i < 14; i++) {
        g.rotate((Math.PI * 2) / 14);
        const len = 70 + Math.random() * 50;
        const ray = g.createLinearGradient(0, 0, len, 0);
        ray.addColorStop(0, 'rgba(255,255,255,0.8)');
        ray.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = ray;
        g.beginPath();
        g.moveTo(30, -10);
        g.lineTo(len, 0);
        g.lineTo(30, 10);
        g.closePath();
        g.fill();
      }
    }),
  );
}

// ------------------------------------------------------------------ main surface material (per piece)

/**
 * The material Gem flashes. Stars and the supernova glow strongly at rest; everything else gets a
 * faint self-glow. The resting level is stored in `userData.baseGlow`.
 */
export function createBodyMaterial(kind: number, nova: boolean): THREE.MeshStandardMaterial {
  const { shape, color } = GEMS[kind];
  const m = new THREE.MeshStandardMaterial({ clippingPlanes, color });
  let baseGlow: number = GEM_LOOK.baseGlow;
  if (nova) {
    m.color.set('#ffffff');
    m.map = sunSurfaceTexture('nova', '#e8f0ff');
    m.emissive.set('#ffffff');
    m.emissiveMap = m.map;
    baseGlow = 1.1;
  } else if (shape === 'redPlanet' || shape === 'ringedPlanet') {
    m.color.set('#ffffff');
    m.map = shape === 'redPlanet' ? rockyTexture(kind) : gasBandTexture(kind);
    m.emissive.set(color);
    m.emissiveMap = m.map;
    m.roughness = 0.85;
  } else if (shape === 'star') {
    m.color.set('#ffffff');
    m.map = sunSurfaceTexture(String(kind), color);
    m.emissive.set(color);
    m.emissiveMap = m.map;
    baseGlow = 0.9;
  } else {
    // UFO hull, rocket trim, black-hole photon ring: coloured metal.
    m.emissive.set(color);
    m.metalness = 0.7;
    m.roughness = 0.3;
    if (shape === 'blackHole') baseGlow = 1.2;
  }
  m.userData.baseGlow = baseGlow;
  m.emissiveIntensity = baseGlow;
  return m;
}

/**
 * Material for the 3D chunks a piece breaks into: the same surface (texture / colour) as the
 * object itself, so a planet shatters into cratered rock, a ringed planet into banded chunks,
 * a star into glowing plasma, and the UFO / rocket / black hole into pieces of their hull.
 * Shared per kind; per-chunk heat (white-hot → cool) comes from the instance colour.
 */
export function fragmentMaterial(kind: number): THREE.MeshStandardMaterial {
  return cached(`fragment${kind}`, () => {
    const body = createBodyMaterial(kind, false);
    const m = new THREE.MeshStandardMaterial({
      map: body.map,
      color: body.color,
      emissive: body.emissive,
      emissiveMap: body.emissiveMap,
      emissiveIntensity: Math.max(0.25, body.userData.baseGlow as number),
      roughness: body.roughness,
      metalness: body.metalness,
      flatShading: true,
    });
    body.dispose();
    return m;
  });
}

// ------------------------------------------------------------------ shared geometry / materials

const sphere = (r: number, w = 32, h = 20) => cached(`sphere${r}`, () => new THREE.SphereGeometry(r, w, h));
const basic = (key: string, make: () => THREE.Material) => cached(`mat-${key}`, make);
const glowBasic = (key: string, color: string, k = 1, extra: Partial<THREE.MeshBasicMaterialParameters> = {}) =>
  basic(key, () => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), toneMapped: false, clippingPlanes, ...extra }));

// ------------------------------------------------------------------ objects

interface ObjectProps {
  kind: number;
  mat: THREE.MeshStandardMaterial;
  seed: number;
}

/** Cratered red planet with polar caps and a little grey moon on an inclined orbit. */
function RedPlanet({ mat, seed }: ObjectProps) {
  const planet = useRef<THREE.Mesh>(null);
  const orbit = useRef<THREE.Group>(null);
  const moonMat = basic('moon', () => new THREE.MeshStandardMaterial({ color: '#b9b4ad', roughness: 0.9, clippingPlanes }));
  useTick((_time, d) => {
    if (planet.current) planet.current.rotation.y += d * 0.35;
    if (orbit.current) orbit.current.rotation.y += d * 1.1;
  });
  return (
    <group rotation-z={0.35}>
      <mesh ref={planet} geometry={sphere(R * 0.74)} material={mat} raycast={noRaycast} />
      <group rotation-x={0.45}>
        <group ref={orbit} rotation-y={seed}>
          <mesh geometry={sphere(R * 0.14, 16, 12)} material={moonMat} position-x={R * 0.98} raycast={noRaycast} />
        </group>
      </group>
    </group>
  );
}

/** A star: glowing granulated surface with two counter-rotating corona layers. */
function Star({ kind, mat, seed, nova }: ObjectProps & { nova?: boolean }) {
  const a = useRef<THREE.Mesh>(null);
  const b = useRef<THREE.Mesh>(null);
  const core = useRef<THREE.Mesh>(null);
  const color = nova ? '#e8f0ff' : GEMS[kind].color;
  const corona = basic(`corona${nova ? 'nova' : kind}`, () =>
    new THREE.MeshBasicMaterial({
      map: coronaTexture(),
      color: new THREE.Color(color).multiplyScalar(nova ? 0.9 : 0.75),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      clippingPlanes,
    }),
  );
  const plane = cached('coronaPlane', () => new THREE.PlaneGeometry(R * 2.3, R * 2.3));
  useTick((_time, d) => {
    if (a.current) a.current.rotation.z += d * 0.4;
    if (b.current) b.current.rotation.z -= d * 0.25;
    if (core.current) core.current.rotation.y += d * 0.2;
  });
  return (
    <group>
      <mesh ref={a} geometry={plane} material={corona} position-z={-0.05} rotation-z={seed} raycast={noRaycast} />
      <mesh ref={b} geometry={plane} material={corona} position-z={-0.04} scale={0.78} rotation-z={-seed} raycast={noRaycast} />
      <mesh ref={core} geometry={sphere(R * 0.52)} material={mat} raycast={noRaycast} />
    </group>
  );
}

/** Flying saucer: metal hull, glass dome with a little pilot, chasing rim lights and a tractor glow. */
function Ufo({ mat, seed }: ObjectProps) {
  const spin = useRef<THREE.Group>(null);
  const lights = useRef<THREE.Group>(null);
  const hull = cached('ufoHull', () => {
    const profile: [number, number][] = [[0, -0.09], [0.16, -0.11], [0.4, -0.03], [0.44, 0], [0.4, 0.035], [0.2, 0.07], [0, 0.075]];
    return new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x * (R / 0.42), y * (R / 0.42))), 40);
  });
  const dome = cached('ufoDome', () => new THREE.SphereGeometry(R * 0.5, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2));
  const glass = basic('ufoGlass', () =>
    new THREE.MeshPhysicalMaterial({ color: '#bdf6ff', transparent: true, opacity: 0.35, emissive: '#5ff3f0', emissiveIntensity: 0.25, roughness: 0.05, clearcoat: 1, clippingPlanes }),
  );
  const pilot = glowBasic('ufoPilot', '#7dffb0', 0.9);
  const lamp = glowBasic('ufoLamp', '#fff2b0', 1.4);
  const beam = basic('ufoBeam', () =>
    new THREE.MeshBasicMaterial({ color: '#7dffb0', transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, clippingPlanes }),
  );
  useTick((time, d) => {
    if (spin.current) spin.current.rotation.y += d * 0.9;
    lights.current?.children.forEach((l, i) => l.scale.setScalar(0.5 + Math.max(0, Math.sin(time * 7 - i * 0.8)) * 0.9));
  });
  return (
    <group rotation-x={0.6} position-y={0.03}>
      <group ref={spin} rotation-y={seed}>
        <mesh geometry={hull} material={mat} raycast={noRaycast} />
        <mesh geometry={sphere(R * 0.13, 12, 10)} material={pilot} position-y={R * 0.24} scale={1.3} raycast={noRaycast} />
        <mesh geometry={dome} material={glass} position-y={R * 0.1} raycast={noRaycast} />
        <group ref={lights}>
          {Array.from({ length: 8 }, (_, i) => {
            const a = (i / 8) * Math.PI * 2;
            return <mesh key={i} geometry={sphere(R * 0.06, 8, 6)} material={lamp} position={[Math.cos(a) * R * 0.86, R * 0.02, Math.sin(a) * R * 0.86]} raycast={noRaycast} />;
          })}
        </group>
      </group>
      <mesh geometry={sphere(R * 0.28, 16, 8)} material={beam} position-y={-R * 0.22} scale={[1, 0.35, 1]} raycast={noRaycast} />
    </group>
  );
}

/** Banded gas giant with a tilted, gapped ring. */
function RingedPlanet({ kind, mat }: ObjectProps) {
  const planet = useRef<THREE.Mesh>(null);
  const ringGeo = cached('ringGeo', () => radialRing(R * 0.78, R * 1.12));
  const ringMat = basic(`ring${kind}`, () =>
    new THREE.MeshStandardMaterial({
      map: ringBandTexture(kind),
      color: new THREE.Color(GEMS[kind].color).lerp(new THREE.Color('#ffffff'), 0.45),
      emissive: GEMS[kind].color,
      emissiveIntensity: 0.25,
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
      clippingPlanes,
    }),
  );
  useTick((_time, d) => {
    if (planet.current) planet.current.rotation.y += d * 0.5;
  });
  return (
    <group rotation-z={0.38}>
      <mesh ref={planet} geometry={sphere(R * 0.56)} material={mat} raycast={noRaycast} />
      <mesh geometry={ringGeo} material={ringMat} rotation-x={-1.2} raycast={noRaycast} />
    </group>
  );
}

/** Black hole: pitch-black event horizon, glowing photon ring and a swirling accretion disc. */
function BlackHole({ kind, mat }: ObjectProps) {
  const disc = cached('discGeo', () => radialRing(R * 0.42, R * 1.12, 128));
  const discMat = basic(`disc${kind}`, () =>
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      clipping: true,
      clippingPlanes,
      uniforms: { uTime: cosmicTime, uColor: { value: new THREE.Color(GEMS[kind].color) } },
      vertexShader: /* glsl */ `
        #include <clipping_planes_pars_vertex>
        varying vec2 vUv;
        varying vec2 vP;
        void main() {
          vUv = uv;
          vP = position.xy;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          #include <clipping_planes_vertex>
        }
      `,
      fragmentShader: /* glsl */ `
        #include <clipping_planes_pars_fragment>
        uniform float uTime;
        uniform vec3 uColor;
        varying vec2 vUv;
        varying vec2 vP;
        void main() {
          #include <clipping_planes_fragment>
          float r = vUv.x;
          float a = atan(vP.y, vP.x);
          // Spiral streaks winding inward (integer multiples of the angle keep it seamless).
          float swirl = 0.5 + 0.5 * sin(a * 3.0 + r * 14.0 - uTime * 3.5);
          float fine = 0.5 + 0.5 * sin(a * 7.0 - r * 30.0 - uTime * 5.0);
          vec3 hot = mix(vec3(1.0, 0.92, 0.85), uColor, smoothstep(0.0, 0.55, r));
          float alpha = smoothstep(0.0, 0.06, r) * (1.0 - smoothstep(0.55, 1.0, r)) * (0.35 + 0.45 * swirl + 0.2 * fine);
          gl_FragColor = vec4(hot * alpha * 1.15, alpha);
        }
      `,
    }),
  );
  const horizon = basic('horizon', () => new THREE.MeshBasicMaterial({ color: '#000000', clippingPlanes }));
  const photonRing = cached('photonRing', () => new THREE.TorusGeometry(R * 0.44, R * 0.035, 8, 48));
  return (
    <group>
      <mesh geometry={disc} material={discMat} rotation={[-1.15, 0, 0.25]} raycast={noRaycast} />
      <mesh geometry={sphere(R * 0.4)} material={horizon} raycast={noRaycast} />
      {/* The photon ring always faces the viewer, like gravitationally lensed light. */}
      <mesh geometry={photonRing} material={mat} raycast={noRaycast} />
    </group>
  );
}

/** Little rocket with fins, a porthole and a flickering exhaust flame. */
function Rocket({ mat, seed }: ObjectProps) {
  const roll = useRef<THREE.Group>(null);
  const flame = useRef<THREE.Group>(null);
  const hull = basic('rocketHull', () => new THREE.MeshStandardMaterial({ color: '#e9eef7', metalness: 0.55, roughness: 0.3, clippingPlanes }));
  const port = basic('rocketPort', () =>
    new THREE.MeshStandardMaterial({ color: '#163a5a', emissive: '#4fc3ff', emissiveIntensity: 0.6, roughness: 0.1, clippingPlanes }),
  );
  const outer = glowBasic('flameOuter', '#ff8a3d', 1.2, { transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
  const inner = glowBasic('flameInner', '#fff2b0', 1.4, { transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
  const body = cached('rocketBody', () => new THREE.CylinderGeometry(R * 0.25, R * 0.3, R * 0.95, 24));
  const nose = cached('rocketNose', () => new THREE.ConeGeometry(R * 0.25, R * 0.45, 24));
  const fin = cached('rocketFin', () => {
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.lineTo(R * 0.32, -R * 0.3);
    s.lineTo(R * 0.32, -R * 0.5);
    s.lineTo(0, -R * 0.3);
    s.closePath();
    return new THREE.ExtrudeGeometry(s, { depth: R * 0.05, bevelEnabled: false }).translate(0, 0, -R * 0.025);
  });
  const cone = cached('flameCone', () => new THREE.ConeGeometry(R * 0.2, R * 0.6, 16).rotateX(Math.PI));
  useTick((time) => {
    const t = time;
    if (roll.current) roll.current.rotation.y = Math.sin(t * 0.9 + seed) * 0.6;
    if (flame.current) {
      const f = 0.8 + Math.random() * 0.35;
      flame.current.scale.set(0.9 + Math.random() * 0.15, f, 0.9 + Math.random() * 0.15);
    }
  });
  return (
    <group rotation-z={-0.62} scale={1.15}>
      <group ref={roll}>
        <mesh geometry={body} material={hull} raycast={noRaycast} />
        <mesh geometry={nose} material={mat} position-y={R * 0.7} raycast={noRaycast} />
        {[0, 1, 2].map((i) => (
          <group key={i} rotation-y={(i / 3) * Math.PI * 2}>
            <mesh geometry={fin} material={mat} position={[R * 0.24, -R * 0.08, 0]} raycast={noRaycast} />
          </group>
        ))}
        <mesh geometry={sphere(R * 0.11, 16, 12)} material={port} position={[0, R * 0.14, R * 0.24]} raycast={noRaycast} />
      </group>
      <group ref={flame} position-y={-R * 0.72}>
        <mesh geometry={cone} material={outer} position-y={-R * 0.22} raycast={noRaycast} />
        <mesh geometry={cone} material={inner} position-y={-R * 0.12} scale={0.55} raycast={noRaycast} />
      </group>
    </group>
  );
}

// ------------------------------------------------------------------ dispatcher

export function SpaceObject({ kind, mat, seed, nova }: ObjectProps & { nova: boolean }) {
  if (nova) return <Star kind={kind} mat={mat} seed={seed} nova />;
  switch (GEMS[kind].shape) {
    case 'redPlanet':
      return <RedPlanet kind={kind} mat={mat} seed={seed} />;
    case 'star':
      return <Star kind={kind} mat={mat} seed={seed} />;
    case 'ufo':
      return <Ufo kind={kind} mat={mat} seed={seed} />;
    case 'ringedPlanet':
      return <RingedPlanet kind={kind} mat={mat} seed={seed} />;
    case 'blackHole':
      return <BlackHole kind={kind} mat={mat} seed={seed} />;
    case 'rocket':
      return <Rocket kind={kind} mat={mat} seed={seed} />;
  }
}

/** Keep the object's useMemo-free API stable for memoised parents. */
export const useSpaceSeed = (id: number) => useMemo(() => (id * 2.399) % (Math.PI * 2), [id]);
