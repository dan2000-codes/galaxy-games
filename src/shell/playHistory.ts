/**
 * Which games this browser has played, so the library can put favourites first.
 * Stored in localStorage as { [gameId]: { last: timestamp, count: times opened } }.
 */
const KEY = 'galaxy-games:plays';

export interface PlayRecord {
  last: number;
  count: number;
}
export type PlayHistory = Record<string, PlayRecord>;

export function loadHistory(): PlayHistory {
  try {
    const h = JSON.parse(localStorage.getItem(KEY) ?? '{}') as unknown;
    return h && typeof h === 'object' ? (h as PlayHistory) : {};
  } catch {
    return {};
  }
}

/** Counts a play of `id` (now), saves it, and returns the new history. */
export function recordPlay(history: PlayHistory, id: string, now = Date.now()): PlayHistory {
  const prev = history[id];
  const next = { ...history, [id]: { last: now, count: (prev?.count ?? 0) + 1 } };
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* private mode: the order just won't be remembered */
  }
  return next;
}

/**
 * Library order: the game played most recently first, then the others by how often they've been
 * played (ties: the more recent first), then games never played, in their usual order.
 */
export function orderGames<T extends { id: string }>(games: T[], history: PlayHistory): T[] {
  const played = games.filter((g) => history[g.id]);
  const unplayed = games.filter((g) => !history[g.id]);
  const byRecent = [...played].sort((a, b) => history[b.id]!.last - history[a.id]!.last);
  const latest = byRecent[0];
  const rest = byRecent
    .slice(1)
    .sort((a, b) => history[b.id]!.count - history[a.id]!.count || history[b.id]!.last - history[a.id]!.last);
  return [...(latest ? [latest] : []), ...rest, ...unplayed];
}
