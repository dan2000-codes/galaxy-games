/**
 * Renders FX events from fxBus:
 *   - Debris: glowing sparkles + lit shards of ice / chains, via one generic pool
 *   - Fragments: the 3D chunks each piece breaks into, textured like the piece itself
 *   - Links: energy beams tracing each match, and lightning arcs for the biggest ones
 *   - Explosions: fireball flash + drifting clouds of glowing gas at the centre of big matches
 *   - Pulses: shockwave rings and line beams
 *   - Popups: floating score numbers
 *   - Collector: projects cleared gems to screen space so the DOM can fly sparks to the score bar
 * All 3D pools are fixed-size and updated every frame (useTick) – zero allocations per frame.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useThree } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { BOARD, EXPLOSION, FX, GEMS, VISUAL, fxScale } from '@/games/gem-cascade/config';
import { fx, type FxEvent } from '@/games/gem-cascade/fx/fxBus';
import { useTick } from './sceneTime';
import { fragmentMaterial } from './spaceObjects';

const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const rand = (a: number, b: number) => a + Math.random() * (b - a);

// ------------------------------------------------------------------ debris (particles & shards)

interface SpawnSpec {
  x: number;
  y: number;
  color: string;
  count: number;
  speed: number;
  size: [number, number];
  life: [number, number];
  /** 0..1 – random mix toward white. */
  whiteness?: number;
  brightness?: number;
  delayMs?: number;
}

interface DebrisProps {
  max: number;
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  gravity: number;
  /** Map an fx event to zero or more spawn requests. */
  pick: (e: FxEvent) => SpawnSpec[] | null;
}

const WHITE = new THREE.Color('#fff');

function Debris({ max, geometry, material, gravity, pick }: DebrisProps) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const s = useMemo(
    () => ({
      pos: new Float32Array(max * 3),
      vel: new Float32Array(max * 3),
      rot: new Float32Array(max * 3),
      spin: new Float32Array(max * 3),
      life: new Float32Array(max),
      maxLife: new Float32Array(max).fill(1),
      size: new Float32Array(max),
      next: 0,
    }),
    [max],
  );
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const color = useMemo(() => new THREE.Color(), []);

  useEffect(() => {
    const m = mesh.current!;
    dummy.scale.setScalar(0);
    dummy.updateMatrix();
    for (let i = 0; i < max; i++) {
      m.setMatrixAt(i, dummy.matrix);
      m.setColorAt(i, WHITE);
    }
    m.instanceMatrix.needsUpdate = true;

    const spawn = (sp: SpawnSpec) => {
      for (let n = 0; n < sp.count; n++) {
        const i = s.next;
        s.next = (s.next + 1) % max;
        const a = Math.random() * Math.PI * 2;
        const v = sp.speed * rand(0.4, 1.2);
        s.pos.set([sp.x + rand(-0.15, 0.15), sp.y + rand(-0.15, 0.15), 0.3], i * 3);
        // Mostly in the board plane so nothing flies into the camera.
        s.vel.set([Math.cos(a) * v, Math.sin(a) * v + 1.5, rand(-0.4, 0.4)], i * 3);
        s.rot.set([rand(0, 6), rand(0, 6), rand(0, 6)], i * 3);
        s.spin.set([rand(-12, 12), rand(-12, 12), rand(-12, 12)], i * 3);
        s.life[i] = s.maxLife[i] = rand(...sp.life);
        s.size[i] = rand(...sp.size);
        // Brightness above 1 glows (bloom); it's halved when the player prefers reduced motion.
        const b = sp.brightness ?? 1;
        color
          .set(sp.color)
          .lerp(WHITE, Math.random() * (sp.whiteness ?? 0))
          .multiplyScalar(b > 1 ? b * fxScale() : b);
        m.setColorAt(i, color);
      }
      m.instanceColor!.needsUpdate = true;
    };

    return fx.subscribe((e) => {
      for (const sp of pick(e) ?? []) {
        if (sp.delayMs) setTimeout(() => spawn(sp), sp.delayMs);
        else spawn(sp);
      }
    });
  }, [max, s, dummy, color, pick]);

  useTick((_time, rawDelta) => {
    const dt = Math.min(rawDelta, 1 / 30);
    const m = mesh.current;
    if (!m) return;
    let any = false;
    for (let i = 0; i < max; i++) {
      if (s.life[i] <= 0) continue;
      any = true;
      s.life[i] -= dt;
      const j = i * 3;
      s.vel[j + 1] += gravity * dt;
      s.vel[j] *= 0.97;
      s.vel[j + 2] *= 0.97;
      for (let k = 0; k < 3; k++) {
        s.pos[j + k] += s.vel[j + k] * dt;
        s.rot[j + k] += s.spin[j + k] * dt;
      }
      const t = Math.max(0, s.life[i] / s.maxLife[i]);
      dummy.position.set(s.pos[j], s.pos[j + 1], s.pos[j + 2]);
      dummy.rotation.set(s.rot[j], s.rot[j + 1], s.rot[j + 2]);
      dummy.scale.setScalar(s.size[i] * Math.min(1, t * 2.5)); // hold size, then shrink out
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    }
    if (any) m.instanceMatrix.needsUpdate = true;
  });

  return <instancedMesh ref={mesh} args={[geometry, material, max]} frustumCulled={false} />;
}

// Sparkles: tiny unlit glints that bloom softly.
const sparkGeometry = new THREE.OctahedronGeometry(1, 0);
const sparkMaterial = new THREE.MeshBasicMaterial({ toneMapped: false });
const pickSparks = (e: FxEvent): SpawnSpec[] | null => {
  const base = { size: [0.05, 0.12] as [number, number], life: [0.45, 0.95] as [number, number] };
  const glint = { whiteness: FX.particleWhiteness, brightness: FX.particleBrightness };
  switch (e.type) {
    case 'burst':
      return [{ ...base, ...glint, x: e.x, y: e.y, color: e.color, count: e.count ?? VISUAL.particlesPerGem, speed: e.speed ?? 4, delayMs: e.delayMs }];
    case 'create':
      return [{ ...base, ...glint, x: e.x, y: e.y, color: e.color, count: 30, speed: 3 }];
    case 'ice':
      return [{ ...base, ...glint, x: e.x, y: e.y, color: '#e8f8ff', count: 12, speed: 3 }];
    case 'unlock':
      return [{ ...base, ...glint, x: e.x, y: e.y, color: '#e0e4ee', count: 10, speed: 3 }];
    default:
      return null;
  }
};

// Shards: lit, faceted fragments of ice slabs and broken chains.
const shardGeometry = new THREE.TetrahedronGeometry(0.17, 0);
const shardMaterial = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.2, metalness: 0.25 });
const pickShards = (e: FxEvent): SpawnSpec[] | null => {
  const base = { speed: 3.2, size: [0.55, 1] as [number, number], life: [0.6, 0.95] as [number, number] };
  switch (e.type) {
    case 'ice':
      return [{ ...base, x: e.x, y: e.y, color: '#d4f1ff', count: 6 }];
    case 'unlock':
      return [{ ...base, x: e.x, y: e.y, color: '#9aa3b5', count: 6, size: [0.4, 0.7] }];
    default:
      return null;
  }
};

// ------------------------------------------------------------------ rings & beams

interface Pulse {
  mesh: THREE.Mesh;
  t: number; // 0..1 progress, >=1 = inactive
  dur: number;
  size: number;
  maxOpacity: number;
  dir?: 'h' | 'v';
}

function usePool(count: number, geometry: THREE.BufferGeometry) {
  return useMemo(
    () =>
      Array.from({ length: count }, (): Pulse => {
        const mat = new THREE.MeshBasicMaterial({
          transparent: true,
          toneMapped: false,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
        });
        const mesh = new THREE.Mesh(geometry, mat);
        mesh.visible = false;
        return { mesh, t: 1, dur: 0.5, size: 1, maxOpacity: 1 };
      }),
    [count, geometry],
  );
}

const ringGeometry = new THREE.RingGeometry(0.9, 1, 64);
const beamGeometry = new THREE.PlaneGeometry(1, 1);

function Pulses() {
  const rings = usePool(10, ringGeometry);
  const beams = usePool(10, beamGeometry);

  useEffect(
    () =>
      fx.subscribe((e: FxEvent) => {
        const spawn = (
          pool: Pulse[], x: number, y: number, color: string, dur: number, size: number,
          brightness: number, maxOpacity: number, dir?: 'h' | 'v',
        ) => {
          const p = pool.find((q) => q.t >= 1) ?? pool[0];
          Object.assign(p, { t: 0, dur, size, dir, maxOpacity: maxOpacity * fxScale() });
          p.mesh.position.set(x, y, 0.1); // flush with the gems, not floating toward the camera
          (p.mesh.material as THREE.MeshBasicMaterial).color.set(color).multiplyScalar(brightness);
          p.mesh.visible = true;
        };
        const ringSize = (s: number) => Math.min(s, FX.maxRingSize);
        const ring = (x: number, y: number, color: string, dur: number, size: number) =>
          spawn(rings, x, y, color, dur, size, FX.ringBrightness, FX.ringMaxOpacity);
        if (e.type === 'ring') ring(e.x, e.y, e.color, 0.6, ringSize(e.size));
        if (e.type === 'create') ring(e.x, e.y, e.color, 0.45, 1.2);
        if (e.type === 'ice') ring(e.x, e.y, '#bfeaff', 0.4, 0.9);
        if (e.type === 'unlock') ring(e.x, e.y, '#d0d6e2', 0.4, 0.9);
        if (e.type === 'blast') {
          // Big matches: one to three staggered shockwave rings from the centre of the match.
          const size = EXPLOSION.fireball[e.power] * 0.9;
          for (let i = 0; i < EXPLOSION.rings[e.power]; i++) {
            setTimeout(() => ring(e.x, e.y, e.color, 0.55 + i * 0.12, ringSize(size * (1 + i * 0.4))), e.delayMs + i * 110);
          }
        }
        if (e.type === 'beam') {
          // Centre on the board's axis so the beam spans exactly the cleared row / column.
          const [bx, by] = e.dir === 'h' ? [0, e.y] : [e.x, 0];
          spawn(beams, bx, by, e.color, 0.45, 1, FX.beamBrightness, FX.beamMaxOpacity, e.dir);
        }
      }),
    [rings, beams],
  );

  useTick((_time, delta) => {
    for (const p of rings) {
      if (p.t >= 1) continue;
      p.t = Math.min(1, p.t + delta / p.dur);
      p.mesh.scale.setScalar(0.2 + easeOut(p.t) * p.size);
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = p.maxOpacity * Math.pow(1 - p.t, 1.5);
      p.mesh.visible = p.t < 1;
    }
    for (const p of beams) {
      if (p.t >= 1) continue;
      p.t = Math.min(1, p.t + delta / p.dur);
      // Beams stay inside the board instead of spilling across the screen.
      const length = p.dir === 'h' ? BOARD.cols : BOARD.rows;
      const thick = FX.beamWidth * (1 - easeOut(p.t)) + 0.04;
      const len = length * easeOut(Math.min(1, p.t * 3));
      p.mesh.scale.set(p.dir === 'h' ? len : thick, p.dir === 'h' ? thick : len, 1);
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = p.maxOpacity * Math.pow(1 - p.t, 1.5);
      p.mesh.visible = p.t < 1;
    }
  });

  return (
    <group>
      {rings.map((p, i) => (
        <primitive key={`r${i}`} object={p.mesh} />
      ))}
      {beams.map((p, i) => (
        <primitive key={`b${i}`} object={p.mesh} />
      ))}
    </group>
  );
}

// ------------------------------------------------------------------ fragments (pieces breaking apart)

const CHUNKS_PER_KIND = 260;
const CHUNK_GRAVITY = -2.5; // it's space: debris drifts rather than drops

/** An irregular rock-like chunk: an icosahedron with each corner pushed in or out. */
function chunkGeometry(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 0);
  const pos = g.attributes.position;
  const jitter = new Map<string, number>(); // same corner → same jitter, so faces stay closed
  for (let i = 0; i < pos.count; i++) {
    const k = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
    if (!jitter.has(k)) jitter.set(k, rand(0.55, 1.25));
    const j = jitter.get(k)!;
    pos.setXYZ(i, pos.getX(i) * j, pos.getY(i) * j, pos.getZ(i) * j);
  }
  g.computeVertexNormals();
  return g;
}

/**
 * The 3D chunks one kind of piece breaks into, textured like the piece itself. They burst out
 * white-hot and cool to their own colour, tumbling and drifting away from the match centre.
 */
function Fragments({ kind }: { kind: number }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const geometry = useMemo(chunkGeometry, []);
  const material = useMemo(() => fragmentMaterial(kind), [kind]);
  const max = CHUNKS_PER_KIND;
  const s = useMemo(
    () => ({
      pos: new Float32Array(max * 3),
      vel: new Float32Array(max * 3),
      rot: new Float32Array(max * 3),
      spin: new Float32Array(max * 3),
      size: new Float32Array(max * 3),
      life: new Float32Array(max),
      maxLife: new Float32Array(max).fill(1),
      next: 0,
    }),
    [max],
  );
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const color = useMemo(() => new THREE.Color(), []);

  useEffect(() => {
    const m = mesh.current!;
    dummy.scale.setScalar(0);
    dummy.updateMatrix();
    for (let i = 0; i < max; i++) {
      m.setMatrixAt(i, dummy.matrix);
      m.setColorAt(i, WHITE);
    }
    m.instanceMatrix.needsUpdate = true;

    const spawn = (e: Extract<FxEvent, { type: 'explode' }>) => {
      const p = e.power;
      // Push away from the centre of the match, so a big match blows outward as one explosion.
      let px = 0;
      let py = 0;
      if (e.from) {
        const dx = e.x - e.from.x;
        const dy = e.y - e.from.y;
        const d = Math.hypot(dx, dy) || 1;
        px = (dx / d) * p * 0.6;
        py = (dy / d) * p * 0.6;
      }
      for (let n = 0; n < EXPLOSION.chunks[p]; n++) {
        const i = s.next;
        s.next = (s.next + 1) % max;
        const a = Math.random() * Math.PI * 2;
        const v = EXPLOSION.chunkSpeed[p] * rand(0.45, 1.15);
        s.pos.set([e.x + Math.cos(a) * 0.12, e.y + Math.sin(a) * 0.12, 0.25], i * 3);
        s.vel.set([Math.cos(a) * v + px, Math.sin(a) * v + py + 0.6, rand(-0.8, 1.6)], i * 3);
        s.rot.set([rand(0, 6), rand(0, 6), rand(0, 6)], i * 3);
        s.spin.set([rand(-10, 10), rand(-10, 10), rand(-10, 10)], i * 3);
        const base = rand(0.06, 0.14) * (1 + p * 0.12);
        s.size.set([base * rand(0.7, 1.3), base * rand(0.7, 1.3), base * rand(0.7, 1.3)], i * 3);
        s.life[i] = s.maxLife[i] = rand(0.75, 1.2) * (1 + p * 0.12);
      }
    };

    return fx.subscribe((e) => {
      if (e.type === 'explode' && e.kind === kind) setTimeout(() => spawn(e), e.delayMs);
    });
  }, [kind, max, s, dummy]);

  useTick((_time, rawDelta) => {
    const dt = Math.min(rawDelta, 1 / 20);
    const m = mesh.current;
    if (!m) return;
    let any = false;
    const drag = Math.exp(-dt * 1.1);
    for (let i = 0; i < max; i++) {
      if (s.life[i] <= 0) continue;
      any = true;
      s.life[i] -= dt;
      const j = i * 3;
      s.vel[j + 1] += CHUNK_GRAVITY * dt;
      for (let k = 0; k < 3; k++) {
        s.vel[j + k] *= drag;
        s.pos[j + k] += s.vel[j + k] * dt;
        s.rot[j + k] += s.spin[j + k] * dt;
      }
      const t = Math.max(0, s.life[i] / s.maxLife[i]); // 1 → 0
      const shrink = Math.min(1, t / 0.25);
      dummy.position.set(s.pos[j], s.pos[j + 1], s.pos[j + 2]);
      dummy.rotation.set(s.rot[j], s.rot[j + 1], s.rot[j + 2]);
      dummy.scale.set(s.size[j] * shrink, s.size[j + 1] * shrink, s.size[j + 2] * shrink);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
      // White-hot at the burst, cooling to the piece's own colours.
      const heat = Math.max(0, (t - 0.55) / 0.45);
      color.setRGB(1 + heat * 1.6, 1 + heat * 1.2, 1 + heat * 0.8);
      m.setColorAt(i, color);
    }
    if (any) {
      m.instanceMatrix.needsUpdate = true;
      m.instanceColor!.needsUpdate = true;
    }
  });

  return <instancedMesh ref={mesh} args={[geometry, material, max]} frustumCulled={false} raycast={() => null} />;
}

// ------------------------------------------------------------------ fireballs & gas clouds

function softTexture(puffy: boolean): THREE.Texture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const blob = (x: number, y: number, r: number, a: number) => {
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, `rgba(255,255,255,${a})`);
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
  };
  if (puffy) for (let i = 0; i < 9; i++) blob(64 + rand(-22, 22), 64 + rand(-22, 22), rand(18, 34), 0.35);
  else blob(64, 64, 64, 1);
  return new THREE.CanvasTexture(c);
}

interface Puff {
  mesh: THREE.Mesh;
  t: number;
  dur: number;
  size: number;
  grow: number;
  vx: number;
  vy: number;
  spin: number;
  peak: number;
}

/** A fireball flash at the centre of a big match, followed by drifting clouds of glowing gas. */
function Explosions() {
  const [flashes, clouds] = useMemo(() => {
    const plane = new THREE.PlaneGeometry(1, 1);
    const make = (count: number, tex: THREE.Texture) =>
      Array.from({ length: count }, (): Puff => {
        const mesh = new THREE.Mesh(
          plane,
          new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
        );
        mesh.visible = false;
        return { mesh, t: 1, dur: 1, size: 1, grow: 1, vx: 0, vy: 0, spin: 0, peak: 1 };
      });
    return [make(8, softTexture(false)), make(32, softTexture(true))];
  }, []);

  useEffect(
    () =>
      fx.subscribe((e) => {
        if (e.type !== 'blast') return;
        setTimeout(() => {
          const size = EXPLOSION.fireball[e.power];
          const tint = new THREE.Color(e.color);
          const use = (pool: Puff[], init: Partial<Puff>, color: THREE.Color, z: number) => {
            const p = pool.find((q) => q.t >= 1) ?? pool[0];
            Object.assign(p, { t: 0, vx: 0, vy: 0, spin: 0, grow: 1, ...init });
            p.mesh.position.set(e.x, e.y, z);
            p.mesh.rotation.z = Math.random() * Math.PI * 2;
            (p.mesh.material as THREE.MeshBasicMaterial).color.copy(color);
            p.mesh.visible = true;
            return p;
          };
          // Coloured fireball + a quick hot core.
          use(flashes, { dur: 0.3 + e.power * 0.08, size, peak: 0.75 * fxScale() }, tint.clone().lerp(WHITE, 0.3), 0.6);
          use(flashes, { dur: 0.16, size: size * 0.45, peak: 0.8 * fxScale() }, WHITE.clone(), 0.62);
          // Gas clouds billowing outward.
          for (let i = 0; i < 2 + e.power * 2; i++) {
            const a = Math.random() * Math.PI * 2;
            const v = rand(0.4, 1) * size * 0.6;
            const p = use(
              clouds,
              { dur: rand(0.7, 1.1), size: size * rand(0.22, 0.32), grow: rand(1.5, 2), vx: Math.cos(a) * v, vy: Math.sin(a) * v, spin: rand(-1, 1), peak: 0.35 },
              tint.clone().multiplyScalar(0.55),
              0.35,
            );
            p.mesh.position.x += Math.cos(a) * 0.2;
            p.mesh.position.y += Math.sin(a) * 0.2;
          }
        }, e.delayMs);
      }),
    [flashes, clouds],
  );

  useTick((_time, rawDelta) => {
    const dt = Math.min(rawDelta, 1 / 20);
    for (const p of flashes) {
      if (p.t >= 1) continue;
      p.t = Math.min(1, p.t + dt / p.dur);
      p.mesh.scale.setScalar(p.size * (0.3 + 0.7 * easeOut(p.t)));
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = p.peak * (1 - p.t) * (1 - p.t);
      p.mesh.visible = p.t < 1;
    }
    for (const p of clouds) {
      if (p.t >= 1) continue;
      p.t = Math.min(1, p.t + dt / p.dur);
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.vx *= Math.exp(-dt * 1.5);
      p.vy *= Math.exp(-dt * 1.5);
      p.mesh.rotation.z += p.spin * dt;
      p.mesh.scale.setScalar(p.size * (1 + (p.grow - 1) * easeOut(p.t)));
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = p.peak * Math.min(1, p.t * 8) * (1 - p.t);
      p.mesh.visible = p.t < 1;
    }
  });

  return (
    <>
      {flashes.map((p, i) => (
        <primitive key={`f${i}`} object={p.mesh} />
      ))}
      {clouds.map((p, i) => (
        <primitive key={`c${i}`} object={p.mesh} />
      ))}
    </>
  );
}

// ------------------------------------------------------------------ energy links & lightning

interface Segment {
  mesh: THREE.Mesh;
  t: number;
  dur: number;
  width: number;
  peak: number;
  /** Lightning flickers randomly; links pulse smoothly and energise until they burst. */
  lightning: boolean;
}

/** Soft line texture: bright core across the middle, fading to the edges. */
function lineTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 0, 64);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.42, 'rgba(255,255,255,0.6)');
  grad.addColorStop(0.5, 'rgba(255,255,255,1)');
  grad.addColorStop(0.58, 'rgba(255,255,255,0.6)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 64);
  return new THREE.CanvasTexture(c);
}

function Links() {
  const segments = useMemo(() => {
    const plane = new THREE.PlaneGeometry(1, 1);
    const tex = lineTexture();
    return Array.from({ length: 140 }, (): Segment => {
      const mesh = new THREE.Mesh(
        plane,
        new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
      );
      mesh.visible = false;
      return { mesh, t: 1, dur: 1, width: 0.1, peak: 1, lightning: false };
    });
  }, []);

  useEffect(() => {
    const draw = (a: { x: number; y: number }, b: { x: number; y: number }, color: THREE.Color, init: Partial<Segment>, z: number) => {
      const seg = segments.find((q) => q.t >= 1) ?? segments[0];
      Object.assign(seg, { t: 0, ...init });
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      seg.mesh.position.set((a.x + b.x) / 2, (a.y + b.y) / 2, z);
      seg.mesh.rotation.z = Math.atan2(b.y - a.y, b.x - a.x);
      seg.mesh.scale.set(len + seg.width, seg.width, 1);
      (seg.mesh.material as THREE.MeshBasicMaterial).color.copy(color);
      seg.mesh.visible = true;
    };
    return fx.subscribe((e) => {
      if (e.type === 'link') {
        const color = new THREE.Color(e.color).lerp(WHITE, 0.3).multiplyScalar(1.3);
        for (let i = 0; i < e.points.length - 1; i++) {
          draw(e.points[i], e.points[i + 1], color, { dur: e.lifeMs / 1000, width: 0.1 + e.power * 0.05, peak: 0.85 * fxScale(), lightning: false }, 0.5);
        }
      }
      if (e.type === 'lightning') {
        setTimeout(() => {
          const color = new THREE.Color('#d9ccff').multiplyScalar(1.5);
          for (const target of e.targets) {
            // Jagged bolt: subdivide the line and kick each point sideways.
            const steps = 6;
            const dx = target.x - e.x;
            const dy = target.y - e.y;
            const len = Math.hypot(dx, dy) || 1;
            const nx = -dy / len;
            const ny = dx / len;
            let prev = { x: e.x, y: e.y };
            for (let k = 1; k <= steps; k++) {
              const f = k / steps;
              const off = k === steps ? 0 : rand(-0.22, 0.22) * Math.min(1, len / 2);
              const pt = { x: e.x + dx * f + nx * off, y: e.y + dy * f + ny * off };
              draw(prev, pt, color, { dur: rand(0.22, 0.34), width: 0.07, peak: fxScale(), lightning: true }, 0.65);
              prev = pt;
            }
          }
        }, e.delayMs);
      }
    });
  }, [segments]);

  useTick((time, rawDelta) => {
    const dt = Math.min(rawDelta, 1 / 20);
    for (const s of segments) {
      if (s.t >= 1) continue;
      s.t = Math.min(1, s.t + dt / s.dur);
      const mat = s.mesh.material as THREE.MeshBasicMaterial;
      if (s.lightning) {
        mat.opacity = s.peak * (Math.random() < 0.25 ? 0.25 : 1) * (1 - s.t);
      } else {
        // Energise: grows thicker and brighter until the pieces burst, then snaps off.
        const fadeIn = Math.min(1, s.t * 5);
        const fadeOut = s.t > 0.85 ? (1 - s.t) / 0.15 : 1;
        mat.opacity = s.peak * fadeIn * fadeOut * (0.75 + 0.25 * Math.sin(time * 40));
        s.mesh.scale.y = s.width * (0.5 + s.t);
      }
      s.mesh.visible = s.t < 1;
    }
  });

  return (
    <>
      {segments.map((s, i) => (
        <primitive key={i} object={s.mesh} />
      ))}
    </>
  );
}

// ------------------------------------------------------------------ score popups

interface Popup {
  id: number;
  x: number;
  y: number;
  text: string;
  big?: boolean;
}

function Popups() {
  const [items, setItems] = useState<Popup[]>([]);
  useEffect(() => {
    let id = 0;
    return fx.subscribe((e) => {
      if (e.type !== 'popup') return;
      const item = { id: ++id, x: e.x, y: e.y, text: e.text, big: e.big };
      setItems((list) => [...list, item]);
      setTimeout(() => setItems((list) => list.filter((p) => p.id !== item.id)), 1000);
    });
  }, []);
  return (
    <>
      {items.map((p) => (
        <Html key={p.id} position={[p.x, p.y, 1]} center zIndexRange={[10, 0]} pointerEvents="none">
          <div className={`score-popup${p.big ? ' big' : ''}`}>{p.text}</div>
        </Html>
      ))}
    </>
  );
}

// ------------------------------------------------------------------ score-bar sparks

/** Converts 'collect' (board coords) into 'spark' (screen pixels) for the DOM <ScoreSparks/>. */
function Collector() {
  const anchor = useRef<THREE.Group>(null);
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    const v = new THREE.Vector3();
    // ?debug: expose grid → screen projection (accounts for tilt) for automated browser tests.
    if (new URLSearchParams(location.search).has('debug')) {
      Object.assign(window, {
        gameProject: (x: number, y: number) => {
          anchor.current!.localToWorld(v.set(x, y, 0)).project(camera);
          const r = gl.domElement.getBoundingClientRect();
          return [r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height];
        },
      });
    }
    return fx.subscribe((e) => {
      if (e.type !== 'collect' || !anchor.current) return;
      anchor.current.localToWorld(v.set(e.x, e.y, 0.3)).project(camera);
      const r = gl.domElement.getBoundingClientRect();
      fx.emit({
        type: 'spark',
        sx: r.left + ((v.x + 1) / 2) * r.width,
        sy: r.top + ((1 - v.y) / 2) * r.height,
        color: e.color,
      });
    });
  }, [camera, gl]);
  return <group ref={anchor} />;
}

export function Effects() {
  return (
    <>
      <Debris max={VISUAL.maxParticles} geometry={sparkGeometry} material={sparkMaterial} gravity={-7} pick={pickSparks} />
      <Debris max={200} geometry={shardGeometry} material={shardMaterial} gravity={-11} pick={pickShards} />
      {GEMS.map((_, kind) => (
        <Fragments key={kind} kind={kind} />
      ))}
      <Links />
      <Explosions />
      <Pulses />
      <Popups />
      <Collector />
    </>
  );
}
