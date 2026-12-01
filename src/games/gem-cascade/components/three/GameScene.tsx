/** The R3F canvas: background, lighting, reflections, tilting board + effects, and post-processing. */
import { useEffect, useRef } from 'react';
import { Canvas } from '@react-three/fiber';
import { Environment, Lightformer } from '@react-three/drei';
import { Bloom, ChromaticAberration, EffectComposer, ShockWave } from '@react-three/postprocessing';
import type { ChromaticAberrationEffect, ShockWaveEffect } from 'postprocessing';
import { EXPLOSION, JUICE, VISUAL, fxScale } from '@/games/gem-cascade/config';
import { fx } from '@/games/gem-cascade/fx/fxBus';
import { Space } from './Space';
import { Board, TiltGroup } from './Board';
import { Effects } from './Effects';
import { CameraRig } from './CameraRig';
import { SceneTimer, sceneTimer, useTick } from './sceneTime';

/** Two distortion waves so overlapping blasts don't cut each other off. */
function useShockwaves() {
  const a = useRef<ShockWaveEffect>(null);
  const b = useRef<ShockWaveEffect>(null);
  useEffect(() => {
    let flip = false;
    const fire = (x: number, y: number) => {
      const wave = (flip = !flip) ? a.current : b.current;
      if (!wave) return;
      wave.position.set(x, y, 0);
      wave.explode();
    };
    return fx.subscribe((e) => {
      if (fxScale() < 1) return;
      if (e.type === 'shockwave') fire(e.x, e.y);
      if (e.type === 'blast' && e.power >= 3) setTimeout(() => fire(e.x, e.y), e.delayMs);
    });
  }, []);
  return [a, b] as const;
}

/**
 * Explosion impacts on the whole frame: a colour-fringing pulse (chromatic aberration) and, for
 * big ones, a brief slow-motion hit-stop (slows the shared THREE.Timer, so debris, rings and
 * space all hang for a moment). Both are skipped when the player prefers reduced motion.
 */
function ImpactFx({ aberration }: { aberration: React.RefObject<ChromaticAberrationEffect | null> }) {
  const amount = useRef(0);
  useEffect(() => {
    let restore: ReturnType<typeof setTimeout> | undefined;
    return fx.subscribe((e) => {
      if (e.type !== 'impact' || fxScale() < 1) return;
      setTimeout(() => {
        amount.current = Math.max(amount.current, EXPLOSION.aberration[e.power]);
        const scale = EXPLOSION.slowMo[e.power];
        if (scale < 1) {
          sceneTimer.setTimescale(scale);
          clearTimeout(restore);
          restore = setTimeout(() => sceneTimer.setTimescale(1), EXPLOSION.hitStopMs);
        }
      }, e.delayMs);
    });
  }, []);
  useTick((_time, delta) => {
    amount.current *= Math.exp(-delta * 5);
    aberration.current?.offset.set(amount.current, amount.current * 0.6);
  });
  return null;
}

export default function GameScene({ visible = true }: { visible?: boolean }) {
  const [waveA, waveB] = useShockwaves();
  const aberration = useRef<ChromaticAberrationEffect>(null);
  const sw = JUICE.shockwave;

  return (
    // offsetSize: measure the untransformed size, so the canvas stays sharp while the shell shows it scaled down.
    <Canvas resize={{ offsetSize: true }} frameloop={visible ? 'always' : 'never'} dpr={[1, 2]} camera={{ fov: 40, position: [0, 0, 14] }} onCreated={({ gl }) => (gl.localClippingEnabled = true)}>
      <SceneTimer />
      <CameraRig />
      <ImpactFx aberration={aberration} />
      <Space />
      <ambientLight intensity={0.35} />
      <directionalLight position={[3, 5, 6]} intensity={1.4} />
      <pointLight position={[-4, -3, 4]} intensity={20} color="#8a6cff" />

      {/* Procedural studio environment for glossy gem reflections – no HDR download needed. */}
      <Environment resolution={256} frames={1}>
        <Lightformer intensity={3} position={[0, 5, -5]} scale={[10, 3, 1]} />
        <Lightformer intensity={2} position={[-5, 0, 3]} scale={[3, 10, 1]} color="#b9a8ff" />
        <Lightformer intensity={2} position={[5, -2, 3]} scale={[3, 8, 1]} color="#8cf3ff" />
        <Lightformer intensity={1.5} position={[0, -5, 2]} scale={[10, 2, 1]} color="#ffb6e1" />
      </Environment>

      <TiltGroup>
        <Board />
        <Effects />
      </TiltGroup>

      <EffectComposer multisampling={4}>
        <Bloom
          mipmapBlur
          intensity={VISUAL.bloom.intensity}
          luminanceThreshold={VISUAL.bloom.threshold}
          luminanceSmoothing={VISUAL.bloom.smoothing}
        />
        <ShockWave ref={waveA} speed={sw.speed} maxRadius={sw.maxRadius} waveSize={sw.waveSize} amplitude={sw.amplitude} />
        <ShockWave ref={waveB} speed={sw.speed} maxRadius={sw.maxRadius} waveSize={sw.waveSize} amplitude={sw.amplitude} />
        <ChromaticAberration ref={aberration} offset={[0, 0]} radialModulation modulationOffset={0.2} />
      </EffectComposer>
    </Canvas>
  );
}
