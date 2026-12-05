/**
 * Procedural stage layout (pure data, tested): the space base as a grid of tiles, the ground
 * targets placed on it, the schedule of air-enemy waves, and the blinking lights.
 *
 * Positions along the stage are measured in px from its start ("p"); the screen shows
 * p = scroll … scroll + H, with higher p further up the screen.
 */
import { ARENA_ROWS, COLS, H, INTRO_ROWS, STAGE_ROWS, TILE } from './constants';
import { rng } from './rng';

export const EMPTY = 0;
export const HULL = 1;
/** A recessed channel in the hull (drawn darker). */
export const TRENCH = 2;

export type GroundKind = 'turret' | 'twin' | 'silo' | 'bunker' | 'generator' | 'flak' | 'spinner' | 'cannon' | 'radar';
export type WaveKind = 'darts' | 'column' | 'swoopers' | 'gunship' | 'mines' | 'carrier' | 'interceptors' | 'bomber' | 'saucers' | 'lancers';

export interface GroundSpawn {
  kind: GroundKind;
  x: number;
  p: number;
}
export interface Wave {
  kind: WaveKind;
  /** Triggers when the scroll reaches this. */
  at: number;
  seed: number;
}
export interface Light {
  x: number;
  p: number;
  phase: number;
}

export interface Level {
  stage: number;
  difficulty: number;
  seed: number;
  /** rows[r][c]; row 0 is the start of the stage (bottom of the first screen). */
  rows: Uint8Array[];
  ground: GroundSpawn[];
  waves: Wave[];
  lights: Light[];
  /** Scroll where the base stops for the boss (top of the arena at the top of the screen). */
  endScroll: number;
  /** Scroll where the boss warning starts. */
  bossAt: number;
}

/** Big targets take 2×2 tiles. */
export const isBig = (k: GroundKind) => k === 'bunker' || k === 'generator' || k === 'cannon';

export function solidAt(rows: Uint8Array[], col: number, row: number) {
  if (col < 0 || col >= COLS) return false;
  const r = rows[row];
  return !!r && r[col] !== EMPTY;
}

export function generateLevel(stage: number, difficulty: number, seed: number): Level {
  const rand = rng(seed);
  const ri = (a: number, b: number) => a + Math.floor(rand() * (b - a + 1));
  const pick = <T,>(items: T[]) => items[Math.floor(rand() * items.length)]!;
  const rows: Uint8Array[] = [];
  const push = (fill: (c: number) => number) => rows.push(Uint8Array.from({ length: COLS }, (_, c) => fill(c)));

  for (let i = 0; i < INTRO_ROWS; i++) push(() => EMPTY);

  // ---- the base: a run of sections of different shapes
  let last = '';
  while (rows.length < INTRO_ROWS + STAGE_ROWS) {
    const kind = pick(['spine', 'spine', 'twin', 'deck', 'deck', 'gap', 'cross'].filter((k) => k !== last || k === 'spine'));
    last = kind;
    switch (kind) {
      case 'spine': {
        const half = ri(2, 4);
        let c = ri(5, 9);
        let arm = 0;
        const len = ri(18, 32);
        for (let i = 0; i < len; i++) {
          if (i % 5 === 0) c = Math.max(half + 1, Math.min(COLS - 2 - half, c + ri(-1, 1)));
          if (i % 9 === 4 && rand() < 0.65) arm = 2;
          const cc = c;
          const a = arm > 0;
          push((col) => (Math.abs(col - cc) <= half ? (col === cc && half >= 3 ? TRENCH : HULL) : a && col >= 1 && col <= COLS - 2 ? HULL : EMPTY));
          arm--;
        }
        break;
      }
      case 'twin': {
        const w = ri(2, 3);
        const len = ri(16, 26);
        for (let i = 0; i < len; i++) {
          const bridge = i % 8 === 5;
          push((col) => ((col >= 1 && col <= w) || (col >= COLS - 1 - w && col <= COLS - 2) || (bridge && col > 0 && col < COLS - 1) ? HULL : EMPTY));
        }
        break;
      }
      case 'deck': {
        const m = ri(0, 1);
        const t = ri(3, 5);
        const len = ri(14, 24);
        for (let i = 0; i < len; i++) push((col) => (col < m || col >= COLS - m ? EMPTY : col === t || col === COLS - 1 - t ? TRENCH : HULL));
        break;
      }
      case 'cross': {
        const len = 15;
        for (let i = 0; i < len; i++) {
          const arm = i % 5 < 2;
          push((col) => (Math.abs(col - 7) <= 1 || (arm && col >= 1 && col <= COLS - 2) ? HULL : EMPTY));
        }
        break;
      }
      default: {
        const len = ri(6, 11);
        for (let i = 0; i < len; i++) push(() => EMPTY);
      }
    }
  }
  // ---- boss arena: a wide deck framed by trenches
  for (let i = 0; i < ARENA_ROWS; i++) push((col) => (col === 0 || col === COLS - 1 ? EMPTY : i === 2 || i === ARENA_ROWS - 3 || col === 1 || col === COLS - 2 ? TRENCH : HULL));

  const total = rows.length;
  const endScroll = total * TILE - H;
  const solid = (c: number, r: number) => solidAt(rows, c, r);

  // ---- ground targets
  const ground: GroundSpawn[] = [];
  const used = new Set<number>();
  const free = (c: number, r: number) => solid(c, r) && !used.has(r * COLS + c);
  const weights: [GroundKind, number][] = [
    ['turret', 34],
    ['twin', 10 + difficulty * 5],
    ['silo', 9 + difficulty * 3],
    ['flak', 10 + difficulty * 3],
    ['spinner', 6 + difficulty * 3],
    ['radar', 7],
    ['bunker', 7],
    ['cannon', 5 + difficulty * 2],
    ['generator', 7],
  ];
  const sum = weights.reduce((s, [, w]) => s + w, 0);
  const pickKind = (): GroundKind => {
    let x = rand() * sum;
    for (const [k, w] of weights) if ((x -= w) < 0) return k;
    return 'turret';
  };
  const spacing = Math.max(2, 4 - difficulty * 0.5);
  let nextRow = INTRO_ROWS + 3;
  for (let r = nextRow; r < total - ARENA_ROWS - 2; r++) {
    if (r < nextRow) continue;
    const cols = Array.from({ length: COLS }, (_, c) => c).sort(() => rand() - 0.5);
    let placed = 0;
    const want = rand() < 0.3 + difficulty * 0.06 ? 2 : 1;
    for (const c of cols) {
      if (placed >= want) break;
      const kind = pickKind();
      if (isBig(kind)) {
        if (![free(c, r), free(c + 1, r), free(c, r + 1), free(c + 1, r + 1)].every(Boolean)) continue;
        [r * COLS + c, r * COLS + c + 1, (r + 1) * COLS + c, (r + 1) * COLS + c + 1].forEach((k) => used.add(k));
        ground.push({ kind, x: (c + 1) * TILE, p: (r + 1) * TILE });
      } else {
        // Single-tile targets want hull above and below them (not on a thin edge).
        if (!free(c, r) || !solid(c, r + 1) || !solid(c, r - 1)) continue;
        used.add(r * COLS + c);
        ground.push({ kind, x: c * TILE + TILE / 2, p: r * TILE + TILE / 2 });
      }
      placed++;
    }
    if (placed) nextRow = r + Math.round(spacing + rand() * 3);
  }

  // ---- lights along the hull edges
  const lights: Light[] = [];
  for (let r = 0; r < total; r++)
    for (let c = 0; c < COLS; c++) {
      if (!solid(c, r) || rand() > 0.14) continue;
      if (!solid(c - 1, r)) lights.push({ x: c * TILE + 3, p: r * TILE + TILE / 2, phase: rand() * 6.28 });
      else if (!solid(c + 1, r)) lights.push({ x: c * TILE + TILE - 3, p: r * TILE + TILE / 2, phase: rand() * 6.28 });
    }

  // ---- air waves (a capsule carrier every few waves, so upgrades keep coming)
  const waves: Wave[] = [];
  const waveWeights: [WaveKind, number][] = [
    ['darts', 22],
    ['column', 16],
    ['swoopers', 15],
    ['interceptors', 16],
    ['saucers', 11],
    ['lancers', 6 + difficulty * 3],
    ['gunship', 7 + difficulty * 3],
    ['bomber', 4 + difficulty * 3],
    ['mines', 5 + difficulty * 3],
  ];
  const wsum = waveWeights.reduce((s, [, w]) => s + w, 0);
  let at = 240;
  for (let n = 0; at < endScroll - 420; n++) {
    let kind: WaveKind = 'darts';
    if (n % 5 === 2) kind = 'carrier';
    else {
      let x = rand() * wsum;
      for (const [k, w] of waveWeights)
        if ((x -= w) < 0) {
          kind = k;
          break;
        }
    }
    waves.push({ kind, at, seed: Math.floor(rand() * 2 ** 31) });
    at += (190 + rand() * 190) * (1 - Math.min(0.4, difficulty * 0.07));
  }

  return { stage, difficulty, seed, rows, ground, waves, lights, endScroll, bossAt: endScroll - 160 };
}
