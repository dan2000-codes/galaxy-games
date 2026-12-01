/**
 * Scene timing, built on THREE.Timer (THREE.Clock is deprecated as of three r183).
 *
 *  - `sceneTimer`  one shared Timer for the whole scene
 *  - <SceneTimer/> advances it once per frame, before any other frame callback
 *  - `useTick`     use instead of R3F's useFrame: (elapsedSeconds, deltaSeconds, state) => void
 *
 * The Timer is connected to the document, so while the tab is hidden it doesn't build up a huge
 * delta that would make everything jump when you come back.
 */
import { useRef } from 'react';
import { useFrame, type RootState } from '@react-three/fiber';
import * as THREE from 'three';

export const sceneTimer = new THREE.Timer();
if (typeof document !== 'undefined') sceneTimer.connect(document);

/** Must run before every other frame callback; negative priority does so without taking over rendering. */
const TIMER_PRIORITY = -1000;

export function SceneTimer() {
  useFrame((_state, _r3fDelta) => sceneTimer.update(), TIMER_PRIORITY);
  return null;
}

export type TickCallback = (time: number, delta: number, state: RootState) => void;

/** Per-frame callback driven by the shared THREE.Timer (drop-in for useFrame). */
export function useTick(callback: TickCallback) {
  const ref = useRef(callback);
  ref.current = callback;
  useFrame((state) => ref.current(sceneTimer.getElapsed(), sceneTimer.getDelta(), state));
}

/**
 * @react-three/fiber 9 still constructs a THREE.Clock internally for its own render loop, and that
 * can't be swapped out, so three logs its "Clock is deprecated" warning even though none of our code
 * uses Clock. Drop only that exact message; every other three.js log passes through unchanged.
 * Remove this once R3F switches to THREE.Timer.
 */
const R3F_CLOCK_WARNING = 'THREE.Clock: This module has been deprecated';
const previousConsole = THREE.getConsoleFunction();
THREE.setConsoleFunction((type: 'log' | 'warn' | 'error', message: string, ...params: unknown[]) => {
  if (type === 'warn' && message.startsWith(R3F_CLOCK_WARNING)) return;
  if (previousConsole) previousConsole(type, message, ...params);
  else console[type](message, ...params);
});
