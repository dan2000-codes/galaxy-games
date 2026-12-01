/**
 * Shared, cached Three.js pieces used by every board piece: the clip plane, the shader clock,
 * halo glow, glint sparkle, chains and special-piece decorations.
 * The space objects themselves live in spaceObjects.tsx.
 */
import * as THREE from 'three';
import { BOARD, GEMS, GEM_LOOK, VISUAL } from '@/games/gem-cascade/config';

/** Hides gems above the board's top edge, so refills appear to drop in from behind the frame. */
export const boardClipPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), BOARD.rows / 2 + 0.08); // just above the top row

// ------------------------------------------------------------------ shader clock & halo

/** One clock for every gem shader (advanced once per frame by <Board/>). */
export const cosmicTime = { value: 0 };

/** Soft glow disc behind each gem: a radial falloff with no hard edge, gently pulsing. */
export const haloGeometry = new THREE.PlaneGeometry(VISUAL.gemSize * 3.2, VISUAL.gemSize * 3.2);
const haloCache = new Map<number, THREE.ShaderMaterial>();
export function haloMaterial(kind: number): THREE.ShaderMaterial {
  let m = haloCache.get(kind);
  if (m) return m;
  m = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    clipping: true,
    clippingPlanes: [boardClipPlane],
    uniforms: {
      uTime: cosmicTime,
      uColor: { value: new THREE.Color(GEMS[kind].color).multiplyScalar(GEM_LOOK.haloStrength) },
    },
    vertexShader: /* glsl */ `
      #include <clipping_planes_pars_vertex>
      varying vec2 vUv;
      varying float vSeed;
      void main() {
        vUv = uv;
        vSeed = modelMatrix[3].x * 1.37 + modelMatrix[3].y * 2.71;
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
      varying float vSeed;
      void main() {
        #include <clipping_planes_fragment>
        float r = length(vUv - 0.5) * 2.0;
        float glow = pow(max(0.0, 1.0 - r), 2.4);
        float pulse = 0.8 + 0.2 * sin(uTime * 1.6 + vSeed * 2.0);
        gl_FragColor = vec4(uColor * glow * pulse, 1.0);
      }
    `,
  });
  haloCache.set(kind, m);
  return m;
}

// ------------------------------------------------------------------ glint

/** Four-pointed star sprite for occasional sparkle glints. */
function starTexture(): THREE.Texture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const mid = size / 2;
  const glow = g.createRadialGradient(mid, mid, 0, mid, mid, mid * 0.5);
  glow.addColorStop(0, 'rgba(255,255,255,1)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, size, size);
  // Thin cross rays.
  for (const [w, h] of [[size, 6], [6, size]]) {
    const ray = g.createRadialGradient(mid, mid, 0, mid, mid, mid);
    ray.addColorStop(0, 'rgba(255,255,255,0.95)');
    ray.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = ray;
    g.fillRect(mid - w / 2, mid - h / 2, w, h);
  }
  return new THREE.CanvasTexture(c);
}

let glintMat: THREE.SpriteMaterial | null = null;
export function glintMaterial(): THREE.SpriteMaterial {
  glintMat ??= new THREE.SpriteMaterial({
    map: starTexture(),
    color: new THREE.Color('#fff').multiplyScalar(1.6),
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    clippingPlanes: [boardClipPlane],
  });
  return glintMat;
}

// ------------------------------------------------------------------ cracks (pre-explosion)

/** Jagged, branching glowing cracks radiating from the centre – drawn over a piece about to burst. */
function crackTexture(): THREE.Texture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const mid = size / 2;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  const crack = (x: number, y: number, angle: number, len: number, width: number, depth: number) => {
    g.lineWidth = width;
    g.beginPath();
    g.moveTo(x, y);
    const steps = 5;
    for (let i = 0; i < steps; i++) {
      angle += (Math.random() - 0.5) * 0.9;
      x += Math.cos(angle) * (len / steps);
      y += Math.sin(angle) * (len / steps);
      g.lineTo(x, y);
      if (depth > 0 && Math.random() < 0.35) crack(x, y, angle + (Math.random() < 0.5 ? 0.8 : -0.8), len * 0.45, width * 0.6, depth - 1);
    }
    g.stroke();
  };
  // A soft glow pass, then a crisp bright pass.
  for (const [style, w, blur] of [['rgba(255,255,255,0.35)', 9, 6], ['rgba(255,255,255,1)', 3, 0]] as const) {
    g.strokeStyle = style;
    g.shadowColor = 'white';
    g.shadowBlur = blur;
    for (let i = 0; i < 7; i++) crack(mid, mid, (i / 7) * Math.PI * 2 + Math.random() * 0.4, 70 + Math.random() * 40, w, 2);
  }
  return new THREE.CanvasTexture(c);
}

export const crackGeometry = new THREE.PlaneGeometry(VISUAL.gemSize * 2.4, VISUAL.gemSize * 2.4);
let crackTex: THREE.Texture | null = null;
const crackCache = new Map<number, THREE.MeshBasicMaterial>();
export function crackMaterial(kind: number): THREE.MeshBasicMaterial {
  let m = crackCache.get(kind);
  if (!m) {
    crackTex ??= crackTexture();
    m = new THREE.MeshBasicMaterial({
      map: crackTex,
      color: new THREE.Color(GEMS[kind].color).lerp(new THREE.Color('#ffffff'), 0.55).multiplyScalar(1.4),
      transparent: true,
      depthWrite: false,
      depthTest: false, // always visible on top of the piece it is splitting
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      clippingPlanes: [boardClipPlane],
    });
    crackCache.set(kind, m);
  }
  return m;
}

// ------------------------------------------------------------------ specials & obstacles

/** Chain rings wrapped around locked gems. */
export const chainGeometry = new THREE.TorusGeometry(0.44, 0.065, 6, 20);
export const chainMaterial = new THREE.MeshStandardMaterial({
  color: '#aeb6c8',
  emissive: '#3a4152',
  metalness: 0.85,
  roughness: 0.35,
  flatShading: true,
  clippingPlanes: [boardClipPlane],
});

export const stripeGeometry = new THREE.BoxGeometry(0.9, 0.055, 0.055);
export const orbitGeometry = new THREE.TorusGeometry(0.5, 0.035, 8, 48);

export function glowMaterial(color: string, intensity = 3): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color: new THREE.Color(color).multiplyScalar(intensity),
    toneMapped: false,
    clippingPlanes: [boardClipPlane],
  });
}
