/** Procedural canvas textures: planets (seamless, sampled on the sphere), nebula sky, soft glow. */
import * as THREE from 'three';
import type { PlanetInfo } from '../logic/galaxy';
import { mulberry32, type Rng } from '../logic/rng';

/** 3D value noise with a seeded permutation table. */
function makeNoise(r: Rng) {
  const perm = new Uint8Array(512);
  const vals = new Float32Array(256);
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [p[i], p[j]] = [p[j]!, p[i]!];
  }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255]!;
  for (let i = 0; i < 256; i++) vals[i] = r();
  const h = (x: number, y: number, z: number) => vals[perm[perm[perm[x & 255]! + (y & 255)]! + (z & 255)]!]!;
  const s = (t: number) => t * t * (3 - 2 * t);
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const noise = (x: number, y: number, z: number) => {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const u = s(x - xi), v = s(y - yi), w = s(z - zi);
    return lerp(
      lerp(lerp(h(xi, yi, zi), h(xi + 1, yi, zi), u), lerp(h(xi, yi + 1, zi), h(xi + 1, yi + 1, zi), u), v),
      lerp(lerp(h(xi, yi, zi + 1), h(xi + 1, yi, zi + 1), u), lerp(h(xi, yi + 1, zi + 1), h(xi + 1, yi + 1, zi + 1), u), v),
      w,
    );
  };
  return (x: number, y: number, z: number, octaves = 5) => {
    let sum = 0, amp = 0.5, f = 1, norm = 0;
    for (let o = 0; o < octaves; o++) {
      sum += noise(x * f + o * 17.1, y * f, z * f) * amp;
      norm += amp;
      amp *= 0.5;
      f *= 2;
    }
    return sum / norm;
  };
}

type RGB = [number, number, number];
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const hsl = (h: number, s: number, l: number): RGB => {
  const c = new THREE.Color().setHSL(h, s, l);
  return [c.r * 255, c.g * 255, c.b * 255];
};

function canvasTexture(w: number, h: number, paint: (ctx: CanvasRenderingContext2D, img: ImageData) => void) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  paint(ctx, img);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Equirectangular planet surface. Returns colour map + (for lava) an emissive map. */
export function planetTexture(info: PlanetInfo): { map: THREE.Texture; emissive: THREE.Texture | null } {
  const r = mulberry32(info.seed);
  const fbm = makeNoise(r);
  const hue = r();
  const W = 512, H = 256;
  const glow: Uint8ClampedArray | null = info.kind === 'lava' ? new Uint8ClampedArray(W * H * 4) : null;
  const map = canvasTexture(W, H, (ctx, img) => {
    const d = img.data;
    for (let y = 0; y < H; y++) {
      const lat = (y / H - 0.5) * Math.PI;
      for (let x = 0; x < W; x++) {
        const lon = (x / W) * Math.PI * 2;
        const px = Math.cos(lat) * Math.cos(lon), py = Math.sin(lat), pz = Math.cos(lat) * Math.sin(lon);
        let c: RGB;
        let e = 0;
        switch (info.kind) {
          case 'gas': {
            const t = fbm(px * 1.5, py * 1.5, pz * 1.5, 4);
            const band = 0.5 + 0.5 * Math.sin((py * 7 + t * 2.4) * Math.PI);
            c = mix(hsl(hue, 0.55, 0.32), hsl((hue + 0.08) % 1, 0.6, 0.7), band);
            c = mix(c, hsl((hue + 0.5) % 1, 0.3, 0.85), clamp01((fbm(px * 4, py * 9, pz * 4, 3) - 0.62) * 4));
            break;
          }
          case 'ocean': {
            const hgt = fbm(px * 2.2, py * 2.2, pz * 2.2);
            if (Math.abs(lat) > 1.2 + (hgt - 0.5) * 0.4) c = [235, 242, 250];
            else if (hgt > 0.53) c = mix([70, 120, 60], [150, 130, 90], clamp01((hgt - 0.53) * 6));
            else c = mix([10, 30, 90], [30, 90, 160], clamp01(hgt * 1.9));
            break;
          }
          case 'ice': {
            const t = fbm(px * 3, py * 3, pz * 3);
            c = mix([150, 190, 220], [245, 250, 255], t);
            if (Math.abs(t - 0.5) < 0.012) c = [90, 130, 170];
            break;
          }
          case 'lava': {
            const t = fbm(px * 2.5, py * 2.5, pz * 2.5);
            c = mix([25, 18, 18], [70, 50, 45], t);
            const vein = clamp01(1 - Math.abs(t - 0.5) * 30);
            e = vein;
            c = mix(c, [255, 120, 30], vein);
            break;
          }
          case 'desert': {
            const t = fbm(px * 2.5, py * 2.5, pz * 2.5);
            c = mix(hsl(0.07 + hue * 0.05, 0.5, 0.35), hsl(0.1, 0.55, 0.68), t);
            break;
          }
          default: {
            const t = fbm(px * 3, py * 3, pz * 3);
            const crater = fbm(px * 9, py * 9, pz * 9, 2);
            c = mix(hsl(hue, 0.12, 0.25), hsl(hue, 0.1, 0.6), t);
            if (crater > 0.68) c = mix(c, [40, 40, 45], 0.5);
          }
        }
        const i = (y * W + x) * 4;
        d[i] = c[0];
        d[i + 1] = c[1];
        d[i + 2] = c[2];
        d[i + 3] = 255;
        if (glow) {
          glow[i] = 255 * e;
          glow[i + 1] = 110 * e;
          glow[i + 2] = 20 * e;
          glow[i + 3] = 255;
        }
      }
    }
    ctx.putImageData(img, 0, 0);
  });
  const emissive = glow
    ? canvasTexture(W, H, (ctx, img) => {
        img.data.set(glow);
        ctx.putImageData(img, 0, 0);
      })
    : null;
  return { map, emissive };
}

export function atmosphereColor(info: PlanetInfo): THREE.Color {
  const by: Record<string, string> = { ocean: '#5fb0ff', gas: '#ffd9a0', ice: '#c8f0ff', lava: '#ff6a2a', desert: '#ffb070', rocky: '#9aa6b8' };
  return new THREE.Color(by[info.kind] ?? '#9aa6b8');
}

/** Ring texture: 1D radial bands (u = radius). */
export function ringTexture(seed: number) {
  const r = mulberry32(seed);
  return canvasTexture(256, 1, (ctx, img) => {
    const d = img.data;
    for (let x = 0; x < 256; x++) {
      const band = 0.5 + 0.5 * Math.sin(x * 0.35 + r() * 0.6) * Math.sin(x * 0.07);
      const edge = Math.min(1, x / 20, (255 - x) / 20);
      d[x * 4] = 220;
      d[x * 4 + 1] = 205;
      d[x * 4 + 2] = 180;
      d[x * 4 + 3] = 255 * band * edge * 0.8;
    }
    ctx.putImageData(img, 0, 0);
  });
}

/** Nebula backdrop for the sky sphere, tinted per system. */
export function skyTexture(seed: number, tint: THREE.Color) {
  const r = mulberry32(seed);
  const fbm = makeNoise(r);
  const a: RGB = [tint.r * 255, tint.g * 255, tint.b * 255];
  const b = hsl(r(), 0.6, 0.45);
  const W = 512, H = 256;
  return canvasTexture(W, H, (ctx, img) => {
    const d = img.data;
    for (let y = 0; y < H; y++) {
      const lat = (y / H - 0.5) * Math.PI;
      for (let x = 0; x < W; x++) {
        const lon = (x / W) * Math.PI * 2;
        const px = Math.cos(lat) * Math.cos(lon), py = Math.sin(lat), pz = Math.cos(lat) * Math.sin(lon);
        const n = fbm(px * 1.6, py * 1.6, pz * 1.6, 5);
        const m = fbm(px * 2.5 + 9, py * 2.5, pz * 2.5, 4);
        const k = clamp01((n - 0.45) * 2.2) ** 2 * 0.3;
        const c = mix(a, b, m);
        const i = (y * W + x) * 4;
        d[i] = 3 + c[0] * k;
        d[i + 1] = 4 + c[1] * k;
        d[i + 2] = 10 + c[2] * k;
        d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  });
}

let glow: THREE.Texture | null = null;
/** Soft round glow used for engines, the sun, lights and particles. */
export function glowTexture() {
  if (glow) return glow;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.2, 'rgba(255,255,255,0.7)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.18)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  glow = new THREE.CanvasTexture(c);
  glow.colorSpace = THREE.SRGBColorSpace;
  return glow;
}
