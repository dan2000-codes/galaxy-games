export type Screen = 'title' | 'intro' | 'play' | 'gameover';

/**
 * The bridge between the game and the React HUD. The game simply assigns values
 * (`hud.score = 120`); SpaceRobotsGame.tsx subscribes and re-renders when they change.
 * (This replaced Vue's `reactive()` when the game moved into Galaxy Games, so the engine code is unchanged.)
 */
const state = {
  screen: 'title' as Screen,
  score: 0,
  hiScore: 0,
  lives: null as number | null, // null hides the bottom row (title screen)
  rank: 1,
  missionLabel: '', // "MISSION 2" or "BOSS MISSION"
  missionTitle: '',
  showRestartPrompt: false,
};

export type HudState = typeof state;

const listeners = new Set<() => void>();
let snapshot: Readonly<HudState> = { ...state };

export const hud: HudState = new Proxy(state, {
  set(target, key, value) {
    const k = key as keyof HudState;
    if (target[k] !== value) {
      (target as Record<string, unknown>)[k] = value;
      snapshot = { ...target };
      listeners.forEach((l) => l());
    }
    return true;
  },
});

/** For React's useSyncExternalStore. */
export function subscribeHud(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
export const getHud = () => snapshot;
