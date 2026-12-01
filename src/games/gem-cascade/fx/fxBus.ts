/**
 * Fire-and-forget visual effect events.
 * The store emits these; the <Effects/> component renders them.
 * Kept outside React state so effects never cause re-renders of the board.
 */
import type { Special } from '@/games/gem-cascade/game/types';
import type { Power } from './explosion';

type Point = { x: number; y: number };

export type FxEvent =
  | { type: 'burst'; x: number; y: number; color: string; count?: number; speed?: number; delayMs?: number }
  | { type: 'ring'; x: number; y: number; color: string; size: number }
  | { type: 'beam'; x: number; y: number; dir: 'h' | 'v'; color: string }
  | { type: 'popup'; x: number; y: number; text: string; color: string; big?: boolean }
  | { type: 'shake'; strength: number }
  | { type: 'create'; x: number; y: number; color: string; special: Special }
  /** A cleared piece bursts into 3D chunks of itself (after `delayMs`, when its cracking ends). */
  | { type: 'explode'; x: number; y: number; kind: number; power: Power; delayMs: number; from?: Point }
  /** Energy link traced through the pieces of a match, just before they explode. */
  | { type: 'link'; points: Point[]; color: string; power: Power; lifeMs: number }
  /** Fireball, smoke and rings at the centre of a big match. */
  | { type: 'blast'; x: number; y: number; color: string; power: Power; delayMs: number }
  /** Lightning arcs from a blast centre to exploding pieces. */
  | { type: 'lightning'; x: number; y: number; targets: Point[]; delayMs: number }
  /** Whole-screen impact: shake, zoom punch, colour fringing, slow-mo, edge flash. */
  | { type: 'impact'; power: Power; color: string; delayMs: number }
  /** Push nearby gems away (they wobble back). */
  | { type: 'ripple'; x: number; y: number; strength: number }
  /** Screen-space distortion wave (big blasts). */
  | { type: 'shockwave'; x: number; y: number }
  /** A cleared gem sends a spark to the score bar (world coords). */
  | { type: 'collect'; x: number; y: number; color: string }
  /** Same spark, projected to screen pixels – consumed by the DOM <ScoreSparks/>. */
  | { type: 'spark'; sx: number; sy: number; color: string }
  /** Cascade intensity: 0 = calm, rises with each chain step. */
  | { type: 'heat'; level: number }
  | { type: 'ice'; x: number; y: number; remaining: number }
  | { type: 'unlock'; x: number; y: number };

type Listener = (e: FxEvent) => void;
const listeners = new Set<Listener>();

export const fx = {
  emit(e: FxEvent) {
    listeners.forEach((l) => l(e));
  },
  subscribe(l: Listener) {
    listeners.add(l);
    return () => void listeners.delete(l);
  },
};
