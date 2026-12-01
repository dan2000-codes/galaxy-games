/**
 * Pure match-3 board logic. No React, no Three.js, no timers.
 * Every function takes a grid and returns a NEW grid, so it is trivially testable.
 */
import type {
  Blast,
  ClearStep,
  ClearedTile,
  CollapseResult,
  Grid,
  Mask,
  MatchGroup,
  Pos,
  Rng,
  Run,
  Special,
  Tile,
} from './types';

// ---------------------------------------------------------------- tiles & grid

let nextId = 1;
export function newTile(kind: number, special: Special = 'none'): Tile {
  return { id: nextId++, kind, special };
}

export const rowsOf = (g: Grid) => g.length;
export const colsOf = (g: Grid) => g[0]?.length ?? 0;
export const key = (p: Pos) => `${p.row},${p.col}`;
const unkey = (k: string): Pos => {
  const [row, col] = k.split(',').map(Number);
  return { row, col };
};
export const inBounds = (g: Grid, p: Pos) =>
  p.row >= 0 && p.col >= 0 && p.row < rowsOf(g) && p.col < colsOf(g);
export const at = (g: Grid, p: Pos) => (inBounds(g, p) ? g[p.row][p.col] : null);
export const cloneGrid = (g: Grid): Grid => g.map((r) => r.slice());
export const isAdjacent = (a: Pos, b: Pos) => Math.abs(a.row - b.row) + Math.abs(a.col - b.col) === 1;

export function forEachCell(g: Grid, fn: (tile: Tile | null, pos: Pos) => void) {
  for (let row = 0; row < rowsOf(g); row++)
    for (let col = 0; col < colsOf(g); col++) fn(g[row][col], { row, col });
}

const randomKind = (kinds: number, rng: Rng) => Math.floor(rng() * kinds);

// ---------------------------------------------------------------- creation

/** A fully playable rectangular mask. */
export const fullMask = (rows: number, cols: number): Mask =>
  Array.from({ length: rows }, () => Array<boolean>(cols).fill(true));

/**
 * Build a board with no pre-existing matches and at least one legal move.
 * Cells where `mask` is false stay null (holes). Tiles at `locked` positions start chained.
 */
export function createBoard(mask: Mask, kinds: number, rng: Rng = Math.random, locked: Pos[] = []): Grid {
  const rows = mask.length;
  const cols = mask[0].length;
  const lockedKeys = new Set(locked.map(key));
  for (let attempt = 0; attempt < 200; attempt++) {
    const g: Grid = Array.from({ length: rows }, () => Array<Tile | null>(cols).fill(null));
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        if (!mask[row][col]) continue;
        let kind: number;
        do {
          kind = randomKind(kinds, rng);
        } while (
          (col >= 2 && g[row][col - 1]?.kind === kind && g[row][col - 2]?.kind === kind) ||
          (row >= 2 && g[row - 1][col]?.kind === kind && g[row - 2][col]?.kind === kind)
        );
        g[row][col] = newTile(kind);
        if (lockedKeys.has(key({ row, col }))) g[row][col]!.locked = true;
      }
    }
    if (findPossibleMove(g)) return g;
  }
  throw new Error('Could not generate a playable board');
}

// ---------------------------------------------------------------- matching

/** All straight runs of 3+ identical kinds. */
export function findRuns(g: Grid): Run[] {
  const runs: Run[] = [];
  const scan = (dir: 'h' | 'v') => {
    const outer = dir === 'h' ? rowsOf(g) : colsOf(g);
    const inner = dir === 'h' ? colsOf(g) : rowsOf(g);
    for (let o = 0; o < outer; o++) {
      let start = 0;
      for (let i = 1; i <= inner; i++) {
        const pos = (n: number): Pos => (dir === 'h' ? { row: o, col: n } : { row: n, col: o });
        const cur = i < inner ? at(g, pos(i)) : null;
        const first = at(g, pos(start));
        if (cur && first && cur.kind === first.kind) continue;
        if (first && i - start >= 3) {
          runs.push({ dir, kind: first.kind, cells: Array.from({ length: i - start }, (_, n) => pos(start + n)) });
        }
        start = i;
      }
    }
  };
  scan('h');
  scan('v');
  return runs;
}

/** Runs that share a cell (L / T / + shapes) are merged into one group. */
export function findMatchGroups(g: Grid): MatchGroup[] {
  const runs = findRuns(g);
  const parent = runs.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const owner = new Map<string, number>();
  runs.forEach((run, i) =>
    run.cells.forEach((c) => {
      const k = key(c);
      const j = owner.get(k);
      if (j !== undefined) parent[find(i)] = find(j);
      else owner.set(k, i);
    }),
  );
  const byRoot = new Map<number, MatchGroup>();
  runs.forEach((run, i) => {
    const root = find(i);
    const group = byRoot.get(root) ?? { cells: [], runs: [], kind: run.kind };
    group.runs.push(run);
    byRoot.set(root, group);
  });
  for (const group of byRoot.values()) {
    const seen = new Map<string, Pos>();
    group.runs.forEach((r) => r.cells.forEach((c) => seen.set(key(c), c)));
    group.cells = [...seen.values()];
  }
  return [...byRoot.values()];
}

/** Which special gem (if any) a match group produces. */
export function specialForGroup(group: MatchGroup): Special {
  const longest = Math.max(...group.runs.map((r) => r.cells.length));
  if (longest >= 5) return 'nova';
  const hasH = group.runs.some((r) => r.dir === 'h');
  const hasV = group.runs.some((r) => r.dir === 'v');
  if (hasH && hasV) return 'bomb';
  if (longest === 4) return group.runs[0].dir === 'h' ? 'lineH' : 'lineV';
  return 'none';
}

/** Where a created special appears: the swapped cell if part of the group, else the intersection / middle. */
function spawnPosFor(group: MatchGroup, preferred: Pos[]): Pos {
  const inGroup = preferred.find((p) => group.cells.some((c) => c.row === p.row && c.col === p.col));
  if (inGroup) return inGroup;
  if (group.runs.length > 1) {
    const counts = new Map<string, number>();
    group.runs.forEach((r) => r.cells.forEach((c) => counts.set(key(c), (counts.get(key(c)) ?? 0) + 1)));
    for (const [k, n] of counts) if (n > 1) return unkey(k);
  }
  const longest = group.runs.reduce((a, b) => (b.cells.length > a.cells.length ? b : a));
  return longest.cells[Math.floor(longest.cells.length / 2)];
}

/** Cells affected when a special gem fires. */
export function blastArea(g: Grid, special: Special, pos: Pos, targetKind: number): Pos[] {
  const cells: Pos[] = [];
  switch (special) {
    case 'lineH':
      for (let col = 0; col < colsOf(g); col++) cells.push({ row: pos.row, col });
      break;
    case 'lineV':
      for (let row = 0; row < rowsOf(g); row++) cells.push({ row, col: pos.col });
      break;
    case 'bomb':
      for (let dr = -1; dr <= 1; dr++)
        for (let dc = -1; dc <= 1; dc++) {
          const p = { row: pos.row + dr, col: pos.col + dc };
          if (inBounds(g, p)) cells.push(p);
        }
      break;
    case 'nova':
      forEachCell(g, (t, p) => {
        if (t && (targetKind < 0 || t.kind === targetKind)) cells.push(p);
      });
      break;
  }
  return cells;
}

/**
 * Clear `seeds`, chain-reacting through any special gems hit, while keeping `protect`ed cells
 * (where new specials are being born). `novaTargets` overrides which kind a nova destroys.
 */
function clearCells(
  g: Grid,
  seeds: Pos[],
  creations: { pos: Pos; kind: number; special: Special }[],
  novaTargets = new Map<string, number>(),
): Omit<ClearStep, 'groups'> {
  const grid = cloneGrid(g);
  const toClear = new Set(seeds.map(key));
  const fired = new Set<string>();
  const blasts: Blast[] = [];
  const queue = [...toClear];

  while (queue.length) {
    const k = queue.pop()!;
    const p = unkey(k);
    const tile = at(grid, p);
    if (!tile || tile.special === 'none' || fired.has(k)) continue;
    fired.add(k);
    const target = novaTargets.get(k) ?? tile.kind;
    blasts.push({ special: tile.special, pos: p, kind: target });
    for (const c of blastArea(grid, tile.special, p, target)) {
      const ck = key(c);
      if (!toClear.has(ck)) {
        toClear.add(ck);
        queue.push(ck);
      }
    }
  }

  const protectedKeys = new Set(creations.map((c) => key(c.pos)));
  const cleared: ClearedTile[] = [];
  const unlocked: ClearedTile[] = [];
  for (const k of toClear) {
    if (protectedKeys.has(k)) continue;
    const p = unkey(k);
    const tile = at(grid, p);
    if (!tile) continue;
    if (tile.locked) {
      // First hit only breaks the chain; the gem survives.
      const free: Tile = { ...tile, locked: false };
      grid[p.row][p.col] = free;
      unlocked.push({ tile: free, pos: p });
      continue;
    }
    cleared.push({ tile, pos: p });
    grid[p.row][p.col] = null;
  }

  const created: ClearedTile[] = creations.map(({ pos, kind, special }) => {
    // Reuse the id so the renderer morphs the existing gem rather than spawning a new one.
    const id = at(grid, pos)?.id ?? newTile(kind).id;
    const tile: Tile = { id, kind, special };
    grid[pos.row][pos.col] = tile;
    return { tile, pos };
  });

  return { grid, cleared, created, unlocked, blasts };
}

/** Clear the given cells (firing any specials there). Used by the end-of-level finale. */
export function detonate(g: Grid, cells: Pos[]): ClearStep | null {
  if (!cells.length) return null;
  return { ...clearCells(g, cells, []), groups: [] };
}

/** Resolve all current matches once. Returns null when the board has no matches. */
export function resolveMatches(g: Grid, preferred: Pos[] = []): ClearStep | null {
  const groups = findMatchGroups(g);
  if (!groups.length) return null;
  const creations: { pos: Pos; kind: number; special: Special }[] = [];
  const taken = new Set<string>();
  for (const group of groups) {
    const special = specialForGroup(group);
    if (special === 'none') continue;
    const pos = spawnPosFor(group, preferred);
    if (taken.has(key(pos))) continue;
    taken.add(key(pos));
    creations.push({ pos, kind: group.kind, special });
  }
  const seeds = groups.flatMap((gr) => gr.cells);
  return { ...clearCells(g, seeds, creations), groups };
}

/** True when swapping these two tiles triggers a special effect regardless of matching. */
export function isSpecialSwap(a: Tile | null, b: Tile | null): boolean {
  if (!a || !b) return false;
  return a.special === 'nova' || b.special === 'nova' || (a.special !== 'none' && b.special !== 'none');
}

/**
 * Resolve a swap involving special gems (grid is already swapped: tile from `from` now sits at `to`).
 * - nova + gem     → destroys every gem of that gem's kind
 * - nova + nova    → destroys the whole board
 * - special + special → both fire
 */
export function resolveSpecialSwap(g: Grid, a: Pos, b: Pos): ClearStep | null {
  const ta = at(g, a);
  const tb = at(g, b);
  if (!isSpecialSwap(ta, tb) || !ta || !tb) return null;
  const novaTargets = new Map<string, number>();
  if (ta.special === 'nova') novaTargets.set(key(a), tb.special === 'nova' ? -1 : tb.kind);
  if (tb.special === 'nova') novaTargets.set(key(b), ta.special === 'nova' ? -1 : ta.kind);
  return { ...clearCells(g, [a, b], [], novaTargets), groups: [] };
}

// ---------------------------------------------------------------- moves

export function swap(g: Grid, a: Pos, b: Pos): Grid {
  const grid = cloneGrid(g);
  const t = grid[a.row][a.col];
  grid[a.row][a.col] = grid[b.row][b.col];
  grid[b.row][b.col] = t;
  return grid;
}

export function isValidSwap(g: Grid, a: Pos, b: Pos): boolean {
  const ta = at(g, a);
  const tb = at(g, b);
  if (!isAdjacent(a, b) || !ta || !tb || ta.locked || tb.locked) return false;
  if (isSpecialSwap(at(g, a), at(g, b))) return true;
  return findRuns(swap(g, a, b)).length > 0;
}

/** First legal move found, or null if the board is stuck. */
export function findPossibleMove(g: Grid): [Pos, Pos] | null {
  for (let row = 0; row < rowsOf(g); row++)
    for (let col = 0; col < colsOf(g); col++) {
      const a = { row, col };
      for (const b of [
        { row, col: col + 1 },
        { row: row + 1, col },
      ]) {
        if (inBounds(g, b) && isValidSwap(g, a, b)) return [a, b];
      }
    }
  return null;
}

// ---------------------------------------------------------------- gravity

/**
 * Drop gems into gaps and spawn new ones above the board to fill the columns.
 * Holes in the mask are skipped: gems fall straight past them to the next playable cell.
 */
export function collapse(g: Grid, kinds: number, rng: Rng = Math.random, mask?: Mask): CollapseResult {
  const rows = rowsOf(g);
  const grid = cloneGrid(g);
  const spawned: CollapseResult['spawned'] = [];
  let maxDrop = 0;

  for (let col = 0; col < colsOf(g); col++) {
    const slots: number[] = [];
    for (let row = 0; row < rows; row++) if (!mask || mask[row][col]) slots.push(row);

    let write = 0; // index into slots
    for (const row of slots) {
      const t = grid[row][col];
      if (!t) continue;
      const target = slots[write];
      if (row !== target) {
        grid[target][col] = t;
        grid[row][col] = null;
        maxDrop = Math.max(maxDrop, row - target);
      }
      write++;
    }
    for (let i = 0; write < slots.length; write++, i++) {
      const row = slots[write];
      const tile = newTile(randomKind(kinds, rng));
      grid[row][col] = tile;
      const fromRow = rows + i;
      spawned.push({ tile, pos: { row, col }, fromRow });
      maxDrop = Math.max(maxDrop, fromRow - row);
    }
  }
  return { grid, spawned, maxDrop };
}

/** Rearrange free tiles (keeping ids; locked gems stay put) until there are no matches and a move exists. */
export function shuffle(g: Grid, rng: Rng = Math.random): Grid {
  const tiles: Tile[] = [];
  const slots: Pos[] = [];
  forEachCell(g, (t, p) => {
    if (t && !t.locked) {
      tiles.push(t);
      slots.push(p);
    }
  });
  for (let attempt = 0; attempt < 200; attempt++) {
    for (let i = tiles.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
    }
    const grid = cloneGrid(g);
    slots.forEach((p, i) => (grid[p.row][p.col] = tiles[i]));
    if (!findRuns(grid).length && findPossibleMove(grid)) return grid;
  }
  return g;
}
