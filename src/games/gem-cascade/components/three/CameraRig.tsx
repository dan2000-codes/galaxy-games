/**
 * The canvas fills the whole window (so the background is full-bleed). This rig positions the
 * camera so the board fits in the space *below the HUD*, at any aspect ratio, and applies
 * trauma-based screen shake.
 */
import { useEffect, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import type * as THREE from 'three';
import { BOARD, EXPLOSION, VISUAL, fxScale } from '@/games/gem-cascade/config';
import { fx } from '@/games/gem-cascade/fx/fxBus';
import { useTick } from './sceneTime';

const MARGIN_PX = 12;
const MAX_BOARD_WIDTH_PX = 760;

export function CameraRig() {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const size = useThree((s) => s.size);
  const canvas = useThree((s) => s.gl.domElement);
  const trauma = useRef(0);
  const base = useRef({ y: 0, z: 14 });

  useEffect(() => {
    const hud = document.querySelector('.hud');
    const fit = () => {
      const { width: W, height: H } = size;
      // Measured relative to the canvas and divided by its on-screen scale, so this stays right while
      // the Galaxy Games shell shows the game shrunk (CSS-transformed) in the library.
      const c = canvas.getBoundingClientRect();
      const hudBottom = hud ? ((hud.getBoundingClientRect().bottom - c.top) * H) / (c.height || H) : 0;
      const top = hudBottom + MARGIN_PX;
      const bottom = H - MARGIN_PX;
      const availH = Math.max(120, bottom - top);
      const availW = Math.min(W - MARGIN_PX * 2, MAX_BOARD_WIDTH_PX);
      const w = BOARD.cols + VISUAL.boardPadding * 2;
      const h = BOARD.rows + VISUAL.boardPadding * 2;
      const tanHalf = Math.tan((camera.fov * Math.PI) / 360);
      const aspect = W / H;
      const z = Math.max((h / 2 / tanHalf) * (H / availH), (w / 2 / (tanHalf * aspect)) * (W / availW));
      const worldPerPx = (2 * z * tanHalf) / H;
      // Raising the camera moves the board down the screen, into the free area under the HUD.
      base.current = { z, y: ((top + bottom) / 2 - H / 2) * worldPerPx };
    };
    fit();
    const ro = new ResizeObserver(fit);
    if (hud) ro.observe(hud);
    return () => ro.disconnect();
  }, [camera, size, canvas]);

  // Explosion impacts: shake + a quick zoom "punch" toward the board, at the moment of the burst.
  const punch = useRef(0);
  useEffect(
    () =>
      fx.subscribe((e) => {
        if (e.type === 'shake') trauma.current = Math.min(1, trauma.current + e.strength);
        if (e.type === 'impact') {
          setTimeout(() => {
            trauma.current = Math.min(1, trauma.current + EXPLOSION.shake[e.power] * fxScale());
            punch.current = Math.max(punch.current, EXPLOSION.zoomPunch[e.power] * fxScale());
          }, e.delayMs);
        }
      }),
    [],
  );

  useTick((time, delta) => {
    trauma.current = Math.max(0, trauma.current - delta * 1.8);
    punch.current *= Math.exp(-delta * 6);
    const s = trauma.current * trauma.current * 0.35;
    const t = time * 40;
    camera.position.set(Math.sin(t * 1.1) * s, base.current.y + Math.cos(t * 1.3) * s, base.current.z * (1 - punch.current));
    camera.rotation.z = Math.sin(t * 0.9) * s * 0.05;
  });

  return null;
}
