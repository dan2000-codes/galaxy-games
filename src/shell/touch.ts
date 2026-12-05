/**
 * Touch mode: should games show on-screen controls instead of expecting a keyboard and mouse?
 *
 * There is no browser API that reports "has a keyboard", so this guesses, then follows the player:
 *  - At start: on if the device has a touchscreen and no fine pointer (mouse / trackpad).
 *  - Touching the screen turns it on (e.g. a touchscreen laptop being used as a tablet).
 *  - Pressing a key or moving a mouse turns it off (e.g. a tablet with a keyboard attached).
 *
 * The <html> element gets the class `gg-touch` while it is on, for CSS.
 */
import { useSyncExternalStore } from 'react';

const listeners = new Set<() => void>();
const hasWindow = typeof window !== 'undefined';

function initial() {
  if (!hasWindow) return false;
  const touchscreen = navigator.maxTouchPoints > 0 || 'ontouchstart' in window;
  const finePointer = window.matchMedia?.('(any-pointer: fine)').matches ?? true;
  return touchscreen && !finePointer;
}

let touch = initial();

function set(on: boolean) {
  if (on === touch) return;
  touch = on;
  document.documentElement.classList.toggle('gg-touch', on);
  listeners.forEach((l) => l());
}

if (hasWindow) {
  document.documentElement.classList.toggle('gg-touch', touch);
  const opts = { capture: true, passive: true } as const;
  window.addEventListener('pointerdown', (e) => e.pointerType === 'touch' && set(true), opts);
  window.addEventListener('keydown', () => set(false), opts);
  // Only real mouse movement: touches are reported as pointerType 'touch', and some browsers fire
  // a zero-distance 'mouse' move after a tap, so require actual movement.
  window.addEventListener('pointermove', (e) => e.pointerType === 'mouse' && (e.movementX || e.movementY) && set(false), opts);
}

export const isTouchMode = () => touch;

export function subscribeTouchMode(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** true while the game should show touch controls. Re-renders when that changes. */
export function useTouchMode() {
  return useSyncExternalStore(subscribeTouchMode, isTouchMode, () => false);
}
