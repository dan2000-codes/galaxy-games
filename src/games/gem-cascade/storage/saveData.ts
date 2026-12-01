/**
 * What the game remembers between visits, all in localStorage:
 *   settings  – sound / music switches
 *   progress  – best score per level, the furthest level unlocked, and the level to resume
 *
 * Pure helpers (recordResult etc.) hold the rules, so they're unit-tested without a browser.
 */
import { isCount, isRecord, load, remove, save } from './storage';

// ------------------------------------------------------------------ settings

export interface Settings {
  muted: boolean;
  musicOn: boolean;
}

export const DEFAULT_SETTINGS: Settings = { muted: false, musicOn: true };
const SETTINGS_KEY = 'settings.v1';

export function loadSettings(): Settings {
  return load(SETTINGS_KEY, DEFAULT_SETTINGS, (raw) =>
    isRecord(raw)
      ? {
          muted: typeof raw.muted === 'boolean' ? raw.muted : DEFAULT_SETTINGS.muted,
          musicOn: typeof raw.musicOn === 'boolean' ? raw.musicOn : DEFAULT_SETTINGS.musicOn,
        }
      : null,
  );
}

export const saveSettings = (s: Settings) => save(SETTINGS_KEY, s);

// ------------------------------------------------------------------ progress & high scores

export interface Progress {
  /** Best score per level number. */
  bests: Record<number, number>;
  /** Highest level the player may start (1 = only the first). */
  unlocked: number;
  /** Level to resume on the next visit. */
  current: number;
}

export const EMPTY_PROGRESS: Progress = { bests: {}, unlocked: 1, current: 1 };
const PROGRESS_KEY = 'progress.v1';

export function sanitizeProgress(raw: unknown): Progress | null {
  if (!isRecord(raw)) return null;
  const bests: Record<number, number> = {};
  if (isRecord(raw.bests)) {
    for (const [k, v] of Object.entries(raw.bests)) {
      const level = Number(k);
      if (Number.isInteger(level) && level >= 1 && isCount(v)) bests[level] = Math.floor(v);
    }
  }
  const unlocked = Number.isInteger(raw.unlocked) && (raw.unlocked as number) >= 1 ? (raw.unlocked as number) : 1;
  const current =
    Number.isInteger(raw.current) && (raw.current as number) >= 1 ? Math.min(raw.current as number, unlocked) : 1;
  return { bests, unlocked, current };
}

export const loadProgress = () => load(PROGRESS_KEY, EMPTY_PROGRESS, sanitizeProgress);
export const saveProgress = (p: Progress) => save(PROGRESS_KEY, p);
export const clearProgress = () => remove(PROGRESS_KEY);

/** Record a finished level. Winning unlocks (and resumes at) the next level. */
export function recordResult(p: Progress, level: number, score: number, won: boolean): { progress: Progress; newBest: boolean } {
  const previous = p.bests[level] ?? 0;
  const newBest = score > previous;
  const next = won ? level + 1 : level;
  return {
    progress: {
      bests: newBest ? { ...p.bests, [level]: score } : p.bests,
      unlocked: Math.max(p.unlocked, next),
      current: next,
    },
    newBest,
  };
}

/** Remember which level the player is on (only levels they've unlocked). */
export const withCurrentLevel = (p: Progress, level: number): Progress => ({ ...p, current: Math.min(level, p.unlocked) });
