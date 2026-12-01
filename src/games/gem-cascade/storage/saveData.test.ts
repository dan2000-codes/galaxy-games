import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type KeyValueStore, setStorageBackend } from './storage';
import {
  DEFAULT_SETTINGS,
  EMPTY_PROGRESS,
  clearProgress,
  loadProgress,
  loadSettings,
  recordResult,
  saveProgress,
  saveSettings,
  withCurrentLevel,
} from './saveData';

/** In-memory stand-in for localStorage. */
function memoryStore(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

let store: ReturnType<typeof memoryStore>;
beforeEach(() => setStorageBackend((store = memoryStore())));
afterEach(() => setStorageBackend(undefined));

describe('settings', () => {
  it('defaults when nothing is saved, and round-trips', () => {
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
    saveSettings({ muted: true, musicOn: false });
    expect(loadSettings()).toEqual({ muted: true, musicOn: false });
    expect([...store.data.keys()]).toEqual(['gem-cascade:settings.v1']);
  });

  it('ignores corrupt or wrongly-typed data', () => {
    store.setItem('gem-cascade:settings.v1', '{not json');
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
    store.setItem('gem-cascade:settings.v1', JSON.stringify({ muted: 'yes', musicOn: false }));
    expect(loadSettings()).toEqual({ muted: false, musicOn: false });
  });

  it('keeps working when storage is unavailable', () => {
    setStorageBackend(null);
    expect(saveSettings({ muted: true, musicOn: true })).toBe(false);
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it('survives storage that throws (e.g. quota exceeded / blocked)', () => {
    setStorageBackend({
      getItem: () => { throw new Error('blocked'); },
      setItem: () => { throw new Error('quota'); },
      removeItem: () => { throw new Error('blocked'); },
    });
    expect(saveSettings({ muted: true, musicOn: true })).toBe(false);
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
    expect(() => clearProgress()).not.toThrow();
  });
});

describe('progress & high scores', () => {
  it('records bests, only replacing them when beaten', () => {
    let r = recordResult(EMPTY_PROGRESS, 1, 1200, false);
    expect(r).toMatchObject({ newBest: true, progress: { bests: { 1: 1200 }, unlocked: 1, current: 1 } });
    r = recordResult(r.progress, 1, 900, false);
    expect(r.newBest).toBe(false);
    expect(r.progress.bests[1]).toBe(1200);
  });

  it('winning unlocks and resumes at the next level; losing never re-locks', () => {
    let p = recordResult(EMPTY_PROGRESS, 1, 2000, true).progress;
    expect(p).toMatchObject({ unlocked: 2, current: 2 });
    p = recordResult(p, 2, 100, false).progress;
    expect(p).toMatchObject({ unlocked: 2, current: 2 });
    expect(withCurrentLevel(p, 1).current).toBe(1);
    expect(withCurrentLevel(p, 9).current).toBe(2); // can't jump past what's unlocked
  });

  it('round-trips and sanitises stored progress', () => {
    saveProgress({ bests: { 1: 1500, 3: 900 }, unlocked: 4, current: 3 });
    expect(loadProgress()).toEqual({ bests: { 1: 1500, 3: 900 }, unlocked: 4, current: 3 });

    store.setItem(
      'gem-cascade:progress.v1',
      JSON.stringify({ bests: { 1: 500, x: 9, 2: -4, 3: 'big' }, unlocked: 2, current: 7 }),
    );
    expect(loadProgress()).toEqual({ bests: { 1: 500 }, unlocked: 2, current: 2 });

    clearProgress();
    expect(loadProgress()).toEqual(EMPTY_PROGRESS);
  });
});
