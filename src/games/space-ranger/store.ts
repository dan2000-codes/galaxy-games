/**
 * UI state shared by the engine (writer) and the React HUD (reader).
 * The engine pushes a HUD snapshot ~10× a second; the 3D view and the radar/brackets overlay
 * are drawn by the engine directly, so React never re-renders at frame rate.
 */
import { create } from 'zustand';
import type { Pilot } from './logic/pilot';

export type Screen = 'title' | 'flight' | 'hyperspace' | 'docked' | 'dead';

export interface HudSnapshot {
  speed: number;
  throttle: number;
  boosting: boolean;
  shield: number;
  shieldMax: number;
  hull: number;
  hullMax: number;
  fuel: number;
  fuelMax: number;
  pirates: number;
  piratesTotal: number;
  massLocked: boolean;
  dockable: boolean;
}

export interface Message {
  id: number;
  text: string;
  tone: 'info' | 'good' | 'bad';
}

interface RangerState {
  screen: Screen;
  pilot: Pilot | null;
  /** true when a saved career existed when the game loaded. */
  hasSave: boolean;
  hud: HudSnapshot;
  messages: Message[];
  mapOpen: boolean;
  mapSelected: number | null;
  helpOpen: boolean;
  muted: boolean;
  pushMessage: (text: string, tone?: Message['tone']) => void;
  setMapOpen: (open: boolean) => void;
  selectSystem: (id: number | null) => void;
  setHelpOpen: (open: boolean) => void;
}

let nextId = 1;

export const useRanger = create<RangerState>((set) => ({
  screen: 'title',
  pilot: null,
  hasSave: false,
  hud: {
    speed: 0,
    throttle: 0,
    boosting: false,
    shield: 0,
    shieldMax: 1,
    hull: 0,
    hullMax: 1,
    fuel: 0,
    fuelMax: 1,
    pirates: 0,
    piratesTotal: 0,
    massLocked: false,
    dockable: false,
  },
  messages: [],
  mapOpen: false,
  mapSelected: null,
  helpOpen: false,
  muted: false,
  pushMessage: (text, tone = 'info') => {
    if (!text) return;
    const id = nextId++;
    set((s) => ({ messages: [...s.messages.slice(-4), { id, text, tone }] }));
    setTimeout(() => set((s) => ({ messages: s.messages.filter((m) => m.id !== id) })), 4500);
  },
  setMapOpen: (mapOpen) => set({ mapOpen, helpOpen: false }),
  selectSystem: (mapSelected) => set({ mapSelected }),
  setHelpOpen: (helpOpen) => set({ helpOpen }),
}));
