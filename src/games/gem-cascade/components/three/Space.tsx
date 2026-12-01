/**
 * Deep-space backdrop, all procedural (no image assets):
 *   DeepSpace     – dark gas clouds + a faint galactic dust band (fbm noise shader)
 *   Starfield     – thousands of twinkling stars flying slowly toward the viewer; they warp past
 *                   during cascades ("heat" from fx events)
 *   ShootingStars – an occasional streak across the sky
 *   Planet        – a banded gas giant with atmosphere glow and (theme-dependent) rings
 * Colours follow the current level theme and cross-fade when it changes.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { SPACE, THEMES, fxScale } from '@/games/gem-cascade/config';
import { fx } from '@/games/gem-cascade/fx/fxBus';
import { useGame } from '@/games/gem-cascade/store/gameStore';
import { useTick } from './sceneTime';

type HeatRef = React.MutableRefObject<number>;

/** Shared GLSL value-noise helpers. */
const NOISE = /* glsl */ `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
    return v;
  }
`;

const fade = (delta: number, rate = 1.5) => 1 - Math.exp(-delta * rate);

/** Lerp a set of uniform colours toward the current theme. */
function useThemeColors(pick: (t: (typeof THEMES)[number]) => string[]) {
  const theme = useGame((s) => s.theme);
  const targets = useMemo(() => pick(THEMES[0]).map((c) => new THREE.Color(c)), []);
  useEffect(() => {
    pick(THEMES[theme]).forEach((c, i) => targets[i].set(c));
  }, [theme]);
  return targets;
}

// ------------------------------------------------------------------ deep space gas

function DeepSpace({ heat }: { heat: HeatRef }) {
  const targets = useThemeColors((t) => [...t.nebula, t.accent]);
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uHeat: { value: 0 },
      uA: { value: targets[0].clone() },
      uB: { value: targets[1].clone() },
      uC: { value: targets[2].clone() },
      uHeatColor: { value: targets[3].clone() },
    }),
    [targets],
  );

  useTick((_time, delta) => {
    uniforms.uTime.value += delta;
    uniforms.uHeat.value = heat.current;
    const k = fade(delta);
    uniforms.uA.value.lerp(targets[0], k);
    uniforms.uB.value.lerp(targets[1], k);
    uniforms.uC.value.lerp(targets[2], k);
    uniforms.uHeatColor.value.lerp(targets[3], k);
  });

  return (
    <mesh position-z={-100} renderOrder={-2}>
      <planeGeometry args={[400, 400]} />
      <shaderMaterial
        depthWrite={false}
        toneMapped={false}
        uniforms={uniforms}
        vertexShader={/* glsl */ `
          varying vec2 vUv;
          void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
        `}
        fragmentShader={/* glsl */ `
          uniform float uTime, uHeat;
          uniform vec3 uA, uB, uC, uHeatColor;
          varying vec2 vUv;
          ${NOISE}
          void main() {
            vec2 p = vUv * 22.0;
            float t = uTime * 0.02;
            float warp = fbm(p * 0.7 + vec2(t, -t * 0.6));
            float gas = fbm(p * 0.5 + warp * 1.3 - vec2(t * 0.5, 0.0));
            float wisps = fbm(p * 1.2 + warp - vec2(0.0, t));

            // Diagonal galactic band with dark dust lanes.
            vec2 c = vUv - 0.5;
            float band = exp(-pow(dot(c, normalize(vec2(0.55, -1.0))) * 9.0, 2.0));
            float dust = smoothstep(0.45, 0.75, fbm(p * 1.6 + 3.0));

            vec3 col = uA;
            col = mix(col, uB, smoothstep(0.35, 0.95, gas) * 0.75);
            col = mix(col, uC, smoothstep(0.55, 0.95, wisps) * 0.45);
            col += uB * band * (0.55 - dust * 0.45);
            col += uHeatColor * uHeat * 0.12 * gas;
            col *= 1.0 - smoothstep(0.25, 0.7, length(c)) * 0.6; // vignette
            gl_FragColor = vec4(col, 1.0);
            #include <colorspace_fragment>
          }
        `}
      />
    </mesh>
  );
}

// ------------------------------------------------------------------ starfield

const STAR_NEAR = -4;
const STAR_FAR = -95;

function Starfield({ heat }: { heat: HeatRef }) {
  const gl = useThree((s) => s.gl);
  const [tint] = useThemeColors((t) => [t.star]);
  const travel = useRef(0);

  const geometry = useMemo(() => {
    const n = SPACE.stars;
    const pos = new Float32Array(n * 3);
    const size = new Float32Array(n);
    const phase = new Float32Array(n);
    const color = new Float32Array(n * 3);
    const palette = ['#ffffff', '#ffffff', '#dfe8ff', '#9ec8ff', '#ffe2b8', '#ffc9a8'].map((c) => new THREE.Color(c));
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (Math.random() * 2 - 1) * 90;
      pos[i * 3 + 1] = (Math.random() * 2 - 1) * 60;
      pos[i * 3 + 2] = STAR_FAR + Math.random() * (STAR_NEAR - STAR_FAR);
      size[i] = 1.2 + Math.pow(Math.random(), 7) * 9; // mostly tiny, a few bright ones
      phase[i] = Math.random();
      palette[Math.floor(Math.random() * palette.length)].toArray(color, i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    g.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    g.setAttribute('aColor', new THREE.BufferAttribute(color, 3));
    return g;
  }, []);

  const uniforms = useMemo(
    () => ({
      uTravel: { value: 0 },
      uTime: { value: 0 },
      uPixelRatio: { value: gl.getPixelRatio() },
      uStretch: { value: 1 },
      uTint: { value: tint.clone() },
    }),
    [gl, tint],
  );

  useTick((_time, delta) => {
    const h = heat.current;
    const speed = SPACE.cruiseSpeed + (SPACE.warpSpeed - SPACE.cruiseSpeed) * Math.pow(h, 1.5) * fxScale();
    travel.current += delta * speed;
    uniforms.uTravel.value = travel.current;
    uniforms.uTime.value += delta;
    uniforms.uStretch.value = 1 + h * 0.8;
    uniforms.uTint.value.lerp(tint, fade(delta));
  });

  return (
    <points geometry={geometry} frustumCulled={false} renderOrder={-1}>
      <shaderMaterial
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        toneMapped={false}
        uniforms={uniforms}
        vertexShader={/* glsl */ `
          attribute float aSize, aPhase;
          attribute vec3 aColor;
          uniform float uTravel, uTime, uPixelRatio, uStretch;
          uniform vec3 uTint;
          varying vec3 vColor;
          varying float vAlpha;
          void main() {
            vec3 p = position;
            float range = ${STAR_NEAR.toFixed(1)} - (${STAR_FAR.toFixed(1)});
            p.z = ${STAR_FAR.toFixed(1)} + mod(p.z - (${STAR_FAR.toFixed(1)}) + uTravel, range);
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * mv;
            float life = (p.z - (${STAR_FAR.toFixed(1)})) / range;          // 0 far → 1 near
            float twinkle = 0.7 + 0.3 * sin(uTime * (1.2 + aPhase * 3.0) + aPhase * 40.0);
            vAlpha = smoothstep(0.0, 0.2, life) * (1.0 - smoothstep(0.85, 1.0, life)) * twinkle;
            vColor = aColor * uTint;
            gl_PointSize = aSize * uPixelRatio * uStretch * (75.0 / -mv.z);
          }
        `}
        fragmentShader={/* glsl */ `
          varying vec3 vColor;
          varying float vAlpha;
          void main() {
            vec2 c = gl_PointCoord - 0.5;
            float d = length(c);
            float core = pow(smoothstep(0.5, 0.0, d), 1.8);
            // Faint four-point diffraction spikes (visible on the bigger stars).
            float spikes = (smoothstep(0.06, 0.0, abs(c.x)) + smoothstep(0.06, 0.0, abs(c.y))) * smoothstep(0.5, 0.1, d) * 0.35;
            float a = (core + spikes) * vAlpha;
            if (a < 0.01) discard;
            gl_FragColor = vec4(vColor * a, a);
          }
        `}
      />
    </points>
  );
}

// ------------------------------------------------------------------ shooting stars

interface Streak {
  mesh: THREE.Mesh;
  t: number; // 0..1 progress, >=1 idle
  vx: number;
  vy: number;
}

function ShootingStars() {
  const streaks = useMemo(
    () =>
      Array.from({ length: 2 }, (): Streak => {
        const mat = new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          toneMapped: false,
          uniforms: { uFade: { value: 0 } },
          vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
          fragmentShader: `
            uniform float uFade;
            varying vec2 vUv;
            void main() {
              float tail = pow(vUv.x, 3.0);                 // bright head at x=1
              float core = 1.0 - abs(vUv.y - 0.5) * 2.0;
              float a = tail * core * uFade;
              gl_FragColor = vec4(vec3(0.85, 0.92, 1.0) * a * 1.6, a);
            }`,
        });
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
        mesh.visible = false;
        return { mesh, t: 1, vx: 0, vy: 0 };
      }),
    [],
  );
  const next = useRef(2);

  useTick((_time, delta) => {
    next.current -= delta;
    if (next.current <= 0) {
      next.current = SPACE.shootingStarEvery * (0.5 + Math.random());
      const s = streaks.find((q) => q.t >= 1);
      if (s) {
        const dir = Math.random() < 0.5 ? -1 : 1;
        const angle = -(0.35 + Math.random() * 0.35);
        const speed = 45 + Math.random() * 25;
        s.vx = Math.cos(angle) * speed * dir;
        s.vy = Math.sin(angle) * speed;
        s.t = 0;
        s.mesh.position.set((Math.random() - 0.5) * 50 - dir * 15, 10 + Math.random() * 18, -45);
        s.mesh.rotation.z = Math.atan2(s.vy, s.vx);
        s.mesh.scale.set(7 + Math.random() * 5, 0.09, 1);
        s.mesh.visible = true;
      }
    }
    for (const s of streaks) {
      if (s.t >= 1) continue;
      s.t = Math.min(1, s.t + delta / 0.9);
      s.mesh.position.x += s.vx * delta;
      s.mesh.position.y += s.vy * delta;
      (s.mesh.material as THREE.ShaderMaterial).uniforms.uFade.value = Math.sin(s.t * Math.PI);
      s.mesh.visible = s.t < 1;
    }
  });

  return (
    <>
      {streaks.map((s, i) => (
        <primitive key={i} object={s.mesh} />
      ))}
    </>
  );
}

// ------------------------------------------------------------------ planet

const PLANET_RADIUS = 9;
const PLANET_DEPTH = -45;

function Planet() {
  const group = useRef<THREE.Group>(null);
  const body = useRef<THREE.Mesh>(null);
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const size = useThree((s) => s.size);
  const rings = THEMES[useGame((s) => s.theme)].rings;
  const [base, band, atmo] = useThemeColors((t) => t.planet);

  const uniforms = useMemo(
    () => ({
      uBase: { value: base.clone() },
      uBand: { value: band.clone() },
      uAtmo: { value: atmo.clone() },
      uTime: { value: 0 },
      uLight: { value: new THREE.Vector3(-0.7, 0.55, 0.45).normalize() },
    }),
    [base, band, atmo],
  );

  useTick((_time, delta) => {
    const k = fade(delta);
    uniforms.uBase.value.lerp(base, k);
    uniforms.uBand.value.lerp(band, k);
    uniforms.uAtmo.value.lerp(atmo, k);
    uniforms.uTime.value += delta;
    if (body.current) body.current.rotation.y += delta * 0.025;
    // Park the planet in the lower-right of whatever the screen shape is.
    if (group.current) {
      const dist = camera.position.z - PLANET_DEPTH;
      const halfH = dist * Math.tan((camera.fov * Math.PI) / 360);
      const halfW = halfH * (size.width / size.height);
      group.current.position.set(halfW * 0.78, camera.position.y - halfH * 0.62, PLANET_DEPTH);
    }
  });

  return (
    <group ref={group} rotation-z={0.35}>
      <mesh ref={body}>
        <sphereGeometry args={[PLANET_RADIUS, 64, 48]} />
        <shaderMaterial
          uniforms={uniforms}
          vertexShader={/* glsl */ `
            varying vec3 vObj, vNormal, vView;
            void main() {
              vObj = normalize(position);
              vec4 mv = modelViewMatrix * vec4(position, 1.0);
              vNormal = normalize(normalMatrix * normal);
              vView = normalize(-mv.xyz);
              gl_Position = projectionMatrix * mv;
            }
          `}
          fragmentShader={/* glsl */ `
            uniform vec3 uBase, uBand, uAtmo, uLight;
            uniform float uTime;
            varying vec3 vObj, vNormal, vView;
            ${NOISE}
            void main() {
              float lat = vObj.y;
              // Turbulent latitude bands. Sampling with the 3D surface point (not longitude) avoids a seam.
              float swirl = fbm(vObj.xz * 2.5 + vec2(lat * 5.0, uTime * 0.015));
              float bands = 0.5 + 0.5 * sin(lat * 26.0 + swirl * 5.0);
              float fine = 0.5 + 0.5 * sin(lat * 70.0 + swirl * 9.0);
              vec3 col = mix(uBase, uBand, smoothstep(0.2, 0.9, bands));
              col = mix(col, uAtmo, fine * 0.18);
              float light = smoothstep(-0.15, 0.7, dot(vNormal, uLight));
              col *= 0.04 + light;
              float rim = pow(1.0 - max(dot(vNormal, vView), 0.0), 3.0);
              col += uAtmo * rim * (0.15 + light * 0.9);
              gl_FragColor = vec4(col, 1.0);
              #include <colorspace_fragment>
            }
          `}
        />
      </mesh>
      {/* Atmosphere halo: back faces of a slightly larger sphere, brightest at the edge. */}
      <mesh scale={1.07}>
        <sphereGeometry args={[PLANET_RADIUS, 48, 32]} />
        <shaderMaterial
          side={THREE.BackSide}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          uniforms={uniforms}
          vertexShader={/* glsl */ `
            varying vec3 vNormal, vView;
            void main() {
              vec4 mv = modelViewMatrix * vec4(position, 1.0);
              vNormal = normalize(normalMatrix * normal);
              vView = normalize(-mv.xyz);
              gl_Position = projectionMatrix * mv;
            }
          `}
          fragmentShader={/* glsl */ `
            uniform vec3 uAtmo, uLight;
            varying vec3 vNormal, vView;
            void main() {
              float glow = pow(max(0.0, 0.72 + dot(vNormal, vView)), 4.0);
              float lit = 0.35 + 0.65 * smoothstep(-0.4, 0.6, dot(-vNormal, uLight));
              gl_FragColor = vec4(uAtmo * glow * lit * 0.9, 1.0);
            }
          `}
        />
      </mesh>
      {rings && (
        <mesh rotation={[-1.25, 0.18, 0]}>
          <ringGeometry args={[PLANET_RADIUS * 1.35, PLANET_RADIUS * 2.2, 160, 1]} />
          <shaderMaterial
            side={THREE.DoubleSide}
            transparent
            depthWrite={false}
            uniforms={uniforms}
            vertexShader={/* glsl */ `
              varying vec2 vLocal;
              void main() { vLocal = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
            `}
            fragmentShader={/* glsl */ `
              uniform vec3 uBand, uAtmo;
              varying vec2 vLocal;
              ${NOISE}
              void main() {
                float r = length(vLocal) / ${PLANET_RADIUS.toFixed(1)};
                float t = (r - 1.35) / (2.2 - 1.35);
                float rings = noise(vec2(t * 60.0, 0.0)) * 0.7 + noise(vec2(t * 160.0, 3.0)) * 0.3;
                float gap = smoothstep(0.52, 0.55, t) * (1.0 - smoothstep(0.6, 0.63, t)); // Cassini-style gap
                float a = rings * smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(0.9, 1.0, t)) * (1.0 - gap * 0.9) * 0.55;
                gl_FragColor = vec4(mix(uBand, uAtmo, t) * 0.8, a);
                #include <colorspace_fragment>
              }
            `}
          />
        </mesh>
      )}
    </group>
  );
}

// ------------------------------------------------------------------ root

export function Space() {
  // Cascade heat: jumps up quickly with each chain step, cools down slowly.
  const heat = useRef(0);
  const heatTarget = useRef(0);
  useEffect(() => fx.subscribe((e) => e.type === 'heat' && (heatTarget.current = Math.min(1, e.level * 0.25))), []);
  useTick((_time, delta) => {
    const rising = heatTarget.current > heat.current;
    heat.current += (heatTarget.current - heat.current) * fade(delta, rising ? 5 : 0.7);
  });

  return (
    <>
      <DeepSpace heat={heat} />
      {SPACE.showPlanet && <Planet />}
      <Starfield heat={heat} />
      <ShootingStars />
    </>
  );
}
