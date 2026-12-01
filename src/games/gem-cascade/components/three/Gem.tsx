/**
 * One board piece ("gem" in the code; visually a space object from spaceObjects.tsx).
 * Purely presentational: it receives its grid position and flags, and animates towards them
 * every frame (no React re-renders during animation).
 *
 * Animations: swap (ease in/out), fall (gravity + landing squash), select pulse, hint wobble,
 * special-creation pop, ripple push from nearby blasts, periodic shine sweep, and the clear:
 * the piece shakes, swells and splits with glowing cracks, then vanishes at the burst moment while
 * <Effects/> throws out the 3D chunks it breaks into. Bigger explosions (power) crack for longer.
 */
import { memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import type * as THREE from 'three';
import { ANIM, FX, GEMS, GEM_LOOK, JUICE, fallDurationMs, fxScale } from '@/games/gem-cascade/config';
import { worldX, worldY } from '@/games/gem-cascade/game/layout';
import type { Tile } from '@/games/gem-cascade/game/types';
import { fx } from '@/games/gem-cascade/fx/fxBus';
import { useGame } from '@/games/gem-cascade/store/gameStore';
import { burstDelayMs, type Power } from '@/games/gem-cascade/fx/explosion';
import {
  chainGeometry,
  chainMaterial,
  crackGeometry,
  crackMaterial,
  glintMaterial,
  glowMaterial,
  haloGeometry,
  haloMaterial,
  orbitGeometry,
  stripeGeometry,
} from './gemAssets';
import { useTick } from './sceneTime';
import { SpaceObject, createBodyMaterial, useSpaceSeed } from './spaceObjects';

export interface GemProps {
  tile: Tile;
  row: number;
  col: number;
  dying: boolean;
  /** Explosion tier (1–4) while dying. */
  dyingPower?: Power;
  selected: boolean;
  hinted: boolean;
}

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
/**
 * Gems never take pointer input – the board's hit plane does (see Board.tsx). Disabling raycasts
 * also matters for correctness: Three.js line picking uses a 1-unit tolerance (a whole cell).
 */
const noRaycast = () => null;
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

/** Spring used for the ripple wobble (underdamped → overshoots and settles). */
const RIPPLE_K = 140;
const RIPPLE_DAMP = 9;

interface Motion {
  x: number;
  y: number;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  t0: number;
  dur: number;
  mode: 'none' | 'swap' | 'fall';
  landT: number;
  dieT: number | null;
  morphT: number;
  spinSpeed: number;
  /** Ripple spring offset + velocity. */
  ox: number;
  oy: number;
  vx: number;
  vy: number;
  /** Star glint: when the current one started, and when the next one is due. */
  glintT: number;
  nextGlint: number;
}

function GemImpl({ tile, row, col, dying, dyingPower = 1, selected, hinted }: GemProps) {
  const group = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const deco = useRef<THREE.Group>(null);
  const glint = useRef<THREE.Sprite>(null);
  const crack = useRef<THREE.Mesh>(null);
  const isNova = tile.special === 'nova';
  const isSpecial = tile.special !== 'none';
  const color = GEMS[tile.kind].color;
  const seed = useSpaceSeed(tile.id);

  // The object's main surface – flashed by the selection / clear / shine effects below.
  const material = useMemo(() => createBodyMaterial(tile.kind, isNova), [tile.kind, isNova]);
  const baseGlow = material.userData.baseGlow as number;
  const glow = useMemo(() => glowMaterial(isNova ? color : '#ffffff', 1.6), [color, isNova]);
  useEffect(() => () => (material.dispose(), glow.dispose()), [material, glow]);

  // Initial position: new tiles start above the board (row given by the store) and fall in.
  const m = useRef<Motion>(null as unknown as Motion);
  if (!m.current) {
    const spawnRow = useGame.getState().spawnFrom[tile.id];
    const x = worldX(col);
    const y = worldY(spawnRow ?? row);
    m.current = {
      x, y, fromX: x, fromY: y, toX: x, toY: y, t0: 0, dur: 0, mode: 'none',
      landT: -1e9, dieT: null, morphT: -1e9, spinSpeed: 0.4 + Math.random() * 0.4,
      ox: 0, oy: 0, vx: 0, vy: 0,
      glintT: -1e9, nextGlint: performance.now() + Math.random() * GEM_LOOK.glintEvery * 1000,
    };
  }

  // Start a tween whenever the target cell changes.
  useLayoutEffect(() => {
    const s = m.current;
    const toX = worldX(col);
    const toY = worldY(row);
    if (Math.abs(s.x - toX) < 1e-3 && Math.abs(s.y - toY) < 1e-3) return;
    const falling = Math.abs(s.x - toX) < 1e-3 && toY < s.y;
    Object.assign(s, {
      fromX: s.x, fromY: s.y, toX, toY,
      t0: performance.now(),
      mode: falling ? 'fall' : 'swap',
      dur: falling ? fallDurationMs(s.y - toY) : ANIM.swapMs,
    });
  }, [row, col]);

  useEffect(() => {
    if (dying) m.current.dieT = performance.now();
  }, [dying]);

  // A special gem was created from this tile, or its chain broke → play the "pop" animation.
  const first = useRef({ special: tile.special, locked: tile.locked });
  useEffect(() => {
    if (tile.special !== first.current.special || tile.locked !== first.current.locked) m.current.morphT = performance.now();
  }, [tile.special, tile.locked]);

  // Ripples: nearby blasts push this gem away; the push arrives later the further away it is.
  useEffect(
    () =>
      fx.subscribe((e) => {
        if (e.type !== 'ripple') return;
        const s = m.current;
        const dx = s.x - e.x;
        const dy = s.y - e.y;
        const d = Math.hypot(dx, dy);
        if (d < 0.3 || d > JUICE.rippleRadius) return;
        const push = JUICE.rippleStrength * e.strength * (1 - d / JUICE.rippleRadius) * Math.sqrt(RIPPLE_K) * fxScale();
        setTimeout(() => {
          s.vx += (dx / d) * push;
          s.vy += (dy / d) * push;
        }, d * 45);
      }),
    [],
  );

  useTick((_time, rawDelta) => {
    const delta = Math.min(rawDelta, 1 / 30);
    const s = m.current;
    const g = group.current;
    if (!g || !body.current) return;
    const now = performance.now();

    // --- position tween
    if (s.mode !== 'none') {
      const p = clamp01((now - s.t0) / s.dur);
      const e = s.mode === 'fall' ? p * p : easeInOut(p);
      s.x = s.fromX + (s.toX - s.fromX) * e;
      s.y = s.fromY + (s.toY - s.fromY) * e;
      if (p >= 1) {
        if (s.mode === 'fall') s.landT = now;
        s.mode = 'none';
      }
    }

    // --- ripple spring
    s.vx += (-RIPPLE_K * s.ox - RIPPLE_DAMP * s.vx) * delta;
    s.vy += (-RIPPLE_K * s.oy - RIPPLE_DAMP * s.vy) * delta;
    s.ox += s.vx * delta;
    s.oy += s.vy * delta;

    // --- scale layers (multiplied together)
    let sx = 1;
    let sy = 1;
    let zLift = 0;
    let emissiveBoost = 0;

    const lt = (now - s.landT) / ANIM.landSquashMs;
    if (lt < 1) {
      const squash = Math.sin(lt * Math.PI) * (1 - lt) * 0.35;
      sy *= 1 - squash;
      sx *= 1 + squash * 0.6;
    }
    if (s.mode === 'fall') {
      sy *= 1.06; // slight stretch while falling
      sx *= 0.96;
    }
    if (selected) {
      const k = 1.14 + Math.sin(now * 0.009) * 0.05;
      sx *= k;
      sy *= k;
      zLift = 0.25;
      emissiveBoost += 0.35;
    }
    if (hinted) {
      const k = 1 + Math.max(0, Math.sin(now * 0.008)) * 0.12;
      sx *= k;
      sy *= k;
      emissiveBoost += 0.25 * Math.max(0, Math.sin(now * 0.008));
    }
    const mt = (now - s.morphT) / 450;
    if (mt < 1) {
      const k = 1 + Math.sin(mt * Math.PI) * (1 - mt) * 0.9;
      sx *= k;
      sy *= k;
      emissiveBoost += (1 - mt) * FX.createGlow * fxScale();
    }
    let shakeX = 0;
    let shakeY = 0;
    if (s.dieT !== null) {
      // Crack-up: shake harder and harder, swell, glow hotter… then vanish at the burst moment,
      // when <Effects/> takes over with the chunks this piece breaks into.
      const ct = (now - s.dieT) / burstDelayMs(dyingPower);
      if (ct < 1) {
        const k = 1 + ct * (0.18 + dyingPower * 0.05);
        sx *= k;
        sy *= k;
        const amp = (0.015 + dyingPower * 0.012) * ct * fxScale();
        shakeX = (Math.random() - 0.5) * 2 * amp;
        shakeY = (Math.random() - 0.5) * 2 * amp;
        emissiveBoost += ct * ct * FX.clearGlow * (1 + dyingPower * 0.25) * fxScale();
      } else {
        sx = 0;
        sy = 0;
      }
      zLift = 0.3;
      if (crack.current) {
        crack.current.visible = ct < 1;
        crack.current.scale.setScalar(0.3 + Math.min(1, ct * 1.3) * 0.55); // stays within the piece
        crack.current.rotation.z = seed;
      }
    }

    // --- shine sweep: a soft diagonal band of light passes over the board every few seconds
    const phase = (now / 1000) % JUICE.shineEvery;
    if (phase < JUICE.shineDuration) {
      const band = -7 + (14 * phase) / JUICE.shineDuration;
      const u = (s.x + s.y) * Math.SQRT1_2;
      emissiveBoost += JUICE.shineIntensity * Math.exp(-((u - band) ** 2) * 2.5);
    }

    g.position.set(s.x + s.ox + shakeX, s.y + s.oy + shakeY, zLift);
    g.scale.set(sx, sy, (sx + sy) / 2);
    g.rotation.z = -s.ox * 0.8; // lean with the ripple

    // --- whole-object motion (each object animates its own details: orbits, flames, swirls)
    const b = body.current;
    if (s.dieT !== null) {
      b.rotation.z += delta * 3 * s.spinSpeed; // straining against the cracks
    } else if (selected) {
      b.rotation.z = Math.sin(now * 0.012) * 0.22; // excited wiggle
    } else {
      // Gentle drift, as if floating in zero-g.
      b.rotation.z = Math.sin(now * 0.0007 + tile.id) * 0.08;
      b.rotation.x = Math.sin(now * 0.0005 + tile.id * 2.1) * 0.12;
      b.position.y = Math.sin(now * 0.0011 + tile.id * 1.7) * 0.025;
    }
    material.emissiveIntensity = baseGlow + emissiveBoost;

    // --- star glint: every few seconds a sparkle flashes on a random facet
    if (now > s.nextGlint && s.dieT === null) {
      s.glintT = now;
      s.nextGlint = now + GEM_LOOK.glintEvery * 1000 * (0.5 + Math.random());
      glint.current?.position.set((Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.4, 0.4);
    }
    if (glint.current) {
      const gt = (now - s.glintT) / 450;
      const k = gt < 1 ? Math.sin(gt * Math.PI) : 0;
      glint.current.scale.setScalar(k * 0.55 * fxScale());
    }

    // --- special gem personalities
    if (isNova) {
      // Swirling iridescent shimmer: the glow slowly cycles through the spectrum.
      material.emissive.setHSL((now * 0.00015 + tile.id * 0.13) % 1, 0.85, 0.6);
    }
    if (deco.current) {
      if (tile.special === 'bomb' || isNova) {
        deco.current.rotation.z += delta * 1.6;
        deco.current.rotation.x = Math.sin(now * 0.002) * 0.6;
      }
      if (tile.special === 'lineH' || tile.special === 'lineV') {
        // Stripes pulse in sequence like energy flowing along the line.
        deco.current.children[0]?.children.forEach((c, i) => {
          c.scale.x = 0.75 + Math.max(0, Math.sin(now * 0.01 - i * 1.2)) * 0.35;
        });
      } else {
        deco.current.scale.setScalar(0.85 + Math.sin(now * 0.006 + tile.id) * 0.15);
      }
    }
  });

  return (
    <group ref={group}>
      <group ref={body}>
        <SpaceObject kind={tile.kind} mat={material} seed={seed} nova={isNova} />
      </group>
      <mesh geometry={haloGeometry} material={haloMaterial(tile.kind)} position-z={-0.35} raycast={noRaycast} />
      <sprite ref={glint} material={glintMaterial()} scale={0} raycast={noRaycast} />
      {dying && <mesh ref={crack} geometry={crackGeometry} material={crackMaterial(tile.kind)} position-z={0.45} raycast={noRaycast} />}
      {isSpecial && (
        <group ref={deco}>
          {(tile.special === 'lineH' || tile.special === 'lineV') && (
            <group rotation-z={tile.special === 'lineV' ? Math.PI / 2 : 0} position-z={0.3}>
              {[-0.14, 0, 0.14].map((y) => (
                <mesh key={y} geometry={stripeGeometry} material={glow} position-y={y} />
              ))}
            </group>
          )}
          {tile.special === 'bomb' && (
            <>
              <mesh geometry={orbitGeometry} material={glow} />
              <mesh geometry={orbitGeometry} material={glow} rotation-x={Math.PI / 2} />
            </>
          )}
          {isNova && (
            <>
              <mesh geometry={orbitGeometry} material={glow} scale={1.1} />
              <mesh geometry={orbitGeometry} material={glow} scale={1.1} rotation-y={Math.PI / 3} />
              <mesh geometry={orbitGeometry} material={glow} scale={1.1} rotation-y={-Math.PI / 3} />
            </>
          )}
        </group>
      )}
      {tile.locked && (
        <group position-z={0.15}>
          <mesh geometry={chainGeometry} material={chainMaterial} rotation={[0.5, 0.5, Math.PI / 4]} />
          <mesh geometry={chainGeometry} material={chainMaterial} rotation={[-0.5, 0.5, -Math.PI / 4]} />
        </group>
      )}
    </group>
  );
}

export const Gem = memo(GemImpl);
