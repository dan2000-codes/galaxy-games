/**
 * Tiny, defensive wrapper around the browser's localStorage.
 *
 * Everything is namespaced under "gem-cascade:" and stored as JSON. Reads never throw: if storage
 * is unavailable (private mode, blocked cookies, quota, old/corrupt data), you get the fallback and
 * the game simply runs without persistence.
 */

const PREFIX = 'gem-cascade:';

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

let backendOverride: KeyValueStore | null | undefined;

/** For tests: swap in a fake storage (or null to simulate "unavailable"). */
export function setStorageBackend(store: KeyValueStore | null | undefined) {
  backendOverride = store;
}

function backend(): KeyValueStore | null {
  if (backendOverride !== undefined) return backendOverride;
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null; // accessing localStorage itself can throw when storage is blocked
  }
}

/** Read and validate a stored value; returns `fallback` if missing, unreadable or invalid. */
export function load<T>(key: string, fallback: T, sanitize: (raw: unknown) => T | null): T {
  try {
    const text = backend()?.getItem(PREFIX + key);
    if (text == null) return fallback;
    return sanitize(JSON.parse(text)) ?? fallback;
  } catch {
    return fallback;
  }
}

/** Store a value. Returns false (and carries on) if storage is unavailable or full. */
export function save(key: string, value: unknown): boolean {
  try {
    const store = backend();
    if (!store) return false;
    store.setItem(PREFIX + key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function remove(key: string) {
  try {
    backend()?.removeItem(PREFIX + key);
  } catch {
    /* nothing to do */
  }
}

// ------------------------------------------------------------------ validation helpers

export const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
export const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
