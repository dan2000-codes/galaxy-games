/**
 * Renders the board (shaped backdrop, ice, gems) inside a gently tilting group, and turns pointer
 * input into select / swap actions. Supports both drag-to-swap and tap-tap-to-swap.
 */
import { useCallback, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { type ThreeEvent } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import { BOARD, JUICE, THEMES, VISUAL, fxScale } from '@/games/gem-cascade/config';
import { worldX, worldY } from '@/games/gem-cascade/game/layout';
import type { Pos } from '@/games/gem-cascade/game/types';
import { useGame } from '@/games/gem-cascade/store/gameStore';
import { useTick } from './sceneTime';
import { Gem } from './Gem';
import { boardClipPlane, cosmicTime } from './gemAssets';

const DRAG_THRESHOLD_PX = 18;

// ------------------------------------------------------------------ tilt

const BASE_CLIP = boardClipPlane.clone();

/** Tilts its children toward the pointer (or device orientation on phones) for a sense of depth. */
export function TiltGroup({ children }: { children: ReactNode }) {
  const group = useRef<THREE.Group>(null);
  const target = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      target.current.x = (e.clientX / window.innerWidth) * 2 - 1;
      target.current.y = (e.clientY / window.innerHeight) * 2 - 1;
    };
    const onTilt = (e: DeviceOrientationEvent) => {
      if (e.gamma == null || e.beta == null) return;
      target.current.x = THREE.MathUtils.clamp(e.gamma / 30, -1, 1);
      target.current.y = THREE.MathUtils.clamp((e.beta - 45) / 30, -1, 1);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('deviceorientation', onTilt);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('deviceorientation', onTilt);
    };
  }, []);

  useTick((time, delta) => {
    cosmicTime.value = time; // drives every gem's galaxy + halo shader
    const g = group.current;
    if (!g) return;
    const max = JUICE.maxTilt * fxScale();
    const k = 1 - Math.exp(-delta * 3);
    g.rotation.y += (target.current.x * max - g.rotation.y) * k;
    g.rotation.x += (target.current.y * max - g.rotation.x) * k;
    // Keep the "hide gems above the board" clip plane glued to the tilted board.
    g.updateMatrixWorld();
    boardClipPlane.copy(BASE_CLIP).applyMatrix4(g.matrixWorld);
  });

  return <group ref={group}>{children}</group>;
}

// ------------------------------------------------------------------ backdrop & ice

/** Sci-fi panel texture for cells: dark glass with a thin glowing rim and corner ticks. */
function makeTileTextures() {
  const size = 128;
  const make = (draw: (g: CanvasRenderingContext2D) => void) => {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    draw(c.getContext('2d')!);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const map = make((g) => {
    const grad = g.createRadialGradient(64, 64, 10, 64, 64, 90);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(1, '#9a9a9a');
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
  });
  // Emissive map: only the rim and corner ticks glow.
  const glow = make((g) => {
    g.fillStyle = '#000';
    g.fillRect(0, 0, size, size);
    g.strokeStyle = 'rgba(255,255,255,0.25)';
    g.lineWidth = 1.5;
    g.strokeRect(4, 4, size - 8, size - 8);
    g.strokeStyle = 'rgba(255,255,255,0.7)';
    g.lineWidth = 3;
    const t = 14;
    const corners: [number, number, number, number][] = [
      [4, 4, 1, 1], [size - 4, 4, -1, 1], [4, size - 4, 1, -1], [size - 4, size - 4, -1, -1],
    ];
    for (const [x, y, dx, dy] of corners) {
      g.beginPath();
      g.moveTo(x + dx * t, y);
      g.lineTo(x, y);
      g.lineTo(x, y + dy * t);
      g.stroke();
    }
  });
  return { map, glow };
}

function Backdrop() {
  const mask = useGame((s) => s.mask);
  const theme = THEMES[useGame((s) => s.theme)];
  const tex = useMemo(makeTileTextures, []);
  const cells = useMemo(() => {
    const out: { x: number; y: number; dark: boolean }[] = [];
    mask.forEach((r, row) =>
      r.forEach((on, col) => on && out.push({ x: worldX(col), y: worldY(row), dark: (row + col) % 2 === 0 })),
    );
    return out;
  }, [mask]);
  const pad = VISUAL.boardPadding;
  const w = BOARD.cols + pad;
  const h = BOARD.rows + pad;
  const outline = useMemo(() => {
    const r = 0.25;
    const shape = new THREE.Shape();
    shape.moveTo(-w / 2 + r, -h / 2);
    shape.lineTo(w / 2 - r, -h / 2);
    shape.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
    shape.lineTo(w / 2, h / 2 - r);
    shape.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
    shape.lineTo(-w / 2 + r, h / 2);
    shape.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
    shape.lineTo(-w / 2, -h / 2 + r);
    shape.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
    return new THREE.BufferGeometry().setFromPoints(shape.getPoints(8));
  }, [w, h]);
  const rimColor = useMemo(() => new THREE.Color(theme.grid).multiplyScalar(VISUAL.rimGlow), [theme.grid]);

  return (
    <group position-z={-0.6}>
      {/* Hull panel */}
      <RoundedBox args={[w, h, 0.3]} radius={0.25} smoothness={4} position-z={-0.2}>
        <meshStandardMaterial color={theme.frame} roughness={0.35} metalness={0.8} />
      </RoundedBox>
      {/* Neon rim around the panel */}
      <lineLoop geometry={outline} position-z={-0.04}>
        <lineBasicMaterial color={rimColor} toneMapped={false} />
      </lineLoop>
      {cells.map((c, i) => (
        <mesh key={i} position={[c.x, c.y, 0]}>
          <planeGeometry args={[0.95, 0.95]} />
          <meshStandardMaterial
            color={c.dark ? theme.tileA : theme.tileB}
            map={tex.map}
            emissiveMap={tex.glow}
            emissive={theme.grid}
            emissiveIntensity={VISUAL.gridGlow}
            roughness={0.4}
            metalness={0.5}
          />
        </mesh>
      ))}
    </group>
  );
}

const iceGeometry = new THREE.BoxGeometry(0.92, 0.92, 0.12);
const iceMaterials = [1, 2].map(
  (layers) =>
    new THREE.MeshPhysicalMaterial({
      color: '#d4f1ff',
      emissive: '#7fd8ff',
      emissiveIntensity: layers === 2 ? 0.25 : 0.12,
      roughness: 0.15,
      clearcoat: 1,
      transparent: true,
      opacity: layers === 2 ? 0.8 : 0.5,
    }),
);

/** Frosted slabs under gems on ice cells. Thicker / more opaque with 2 layers. */
function IceLayer() {
  const ice = useGame((s) => s.ice);
  return (
    <group position-z={-0.5}>
      {ice.flatMap((r, row) =>
        r.map((layers, col) =>
          layers > 0 ? (
            <mesh
              key={`${row},${col}`}
              geometry={iceGeometry}
              material={iceMaterials[Math.min(layers, 2) - 1]}
              position={[worldX(col), worldY(row), 0]}
              scale-z={layers}
            />
          ) : null,
        ),
      )}
    </group>
  );
}

// ------------------------------------------------------------------ board

/**
 * Input: one invisible plane covering the board receives all pointer events, and the cell is
 * computed from the exact hit point. This is far more reliable than hit-testing each gem's 3D
 * shape (narrow cuts leave gaps, gems wobble/rock, and decorations overlap neighbours).
 */
function useBoardInput() {
  const select = useGame((s) => s.select);
  const trySwap = useGame((s) => s.trySwap);
  const drag = useRef<{ pos: Pos; x: number; y: number; moved: boolean } | null>(null);

  const onDown = useCallback((e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    const local = e.object.worldToLocal(e.point.clone()); // board coords (plane sits at the board origin)
    const pos = { row: Math.round(local.y + (BOARD.rows - 1) / 2), col: Math.round(local.x + (BOARD.cols - 1) / 2) };
    if (!useGame.getState().mask[pos.row]?.[pos.col]) return; // a hole
    drag.current = { pos, x: e.nativeEvent.clientX, y: e.nativeEvent.clientY, moved: false };
  }, []);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const d = drag.current;
      if (!d || d.moved) return;
      const dx = e.clientX - d.x;
      const dy = e.clientY - d.y;
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
      d.moved = true;
      const target =
        Math.abs(dx) > Math.abs(dy)
          ? { row: d.pos.row, col: d.pos.col + Math.sign(dx) }
          : { row: d.pos.row - Math.sign(dy), col: d.pos.col }; // screen-down = row-down
      if (target.row >= 0 && target.row < BOARD.rows && target.col >= 0 && target.col < BOARD.cols) {
        void trySwap(d.pos, target);
      }
    };
    const onUp = () => {
      const d = drag.current;
      drag.current = null;
      if (d && !d.moved) select(d.pos);
    };
    const onCancel = () => {
      drag.current = null;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    };
  }, [select, trySwap]);

  return onDown;
}

export function Board() {
  const grid = useGame((s) => s.grid);
  const clearing = useGame((s) => s.clearing);
  const selected = useGame((s) => s.selected);
  const hint = useGame((s) => s.hint);
  const onDown = useBoardInput();

  const isAt = (p: Pos | null | undefined, row: number, col: number) => !!p && p.row === row && p.col === col;

  return (
    <>
      <Backdrop />
      <IceLayer />
      {/* Invisible hit surface for all board input (see useBoardInput). */}
      <mesh
        onPointerDown={onDown}
        onPointerOver={() => (document.body.style.cursor = 'pointer')}
        onPointerOut={() => (document.body.style.cursor = '')}
      >
        <planeGeometry args={[BOARD.cols, BOARD.rows]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>
      {grid.flatMap((r, row) =>
        r.map((tile, col) =>
          tile ? (
            <Gem
              key={tile.id}
              tile={tile}
              row={row}
              col={col}
              dying={false}
              selected={isAt(selected, row, col)}
              hinted={isAt(hint?.[0], row, col) || isAt(hint?.[1], row, col)}
            />
          ) : null,
        ),
      )}
      {clearing.map(({ tile, pos, power }) => (
        <Gem key={tile.id} tile={tile} row={pos.row} col={pos.col} dying dyingPower={power} selected={false} hinted={false} />
      ))}
    </>
  );
}
