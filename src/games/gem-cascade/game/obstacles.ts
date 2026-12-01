/** Pure helpers for ice tiles (layers of ice beneath cells, cracked when a gem there is matched). */
import type { IceGrid, Pos } from './types';

export const countIce = (ice: IceGrid) => ice.reduce((s, r) => s + r.reduce((a, b) => a + b, 0), 0);

/** Remove one ice layer from each hit cell. Each cell is hit at most once per call. */
export function hitIce(ice: IceGrid, hits: Pos[]): { ice: IceGrid; cracked: { pos: Pos; remaining: number }[] } {
  const next = ice.map((r) => r.slice());
  const seen = new Set<string>();
  const cracked: { pos: Pos; remaining: number }[] = [];
  for (const p of hits) {
    const k = `${p.row},${p.col}`;
    if (seen.has(k) || !next[p.row]?.[p.col]) continue;
    seen.add(k);
    next[p.row][p.col]--;
    cracked.push({ pos: p, remaining: next[p.row][p.col] });
  }
  return { ice: next, cracked };
}
