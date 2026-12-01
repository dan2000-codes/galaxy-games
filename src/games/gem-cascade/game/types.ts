/** Core data types for the board. Row 0 is the BOTTOM row. */

/**
 * none  – plain gem
 * lineH – clears its whole row (made from a horizontal match of 4)
 * lineV – clears its whole column (made from a vertical match of 4)
 * bomb  – clears a 3x3 area (made from an L / T shaped match)
 * nova  – clears every gem of one kind (made from a match of 5+)
 */
export type Special = 'none' | 'lineH' | 'lineV' | 'bomb' | 'nova';

export interface Tile {
  /** Stable identity – the renderer keys gems by this so they animate instead of remounting. */
  id: number;
  kind: number;
  special: Special;
  /** Chained gem: can't be swapped; the first match/blast that hits it only breaks the chain. */
  locked?: boolean;
}

export interface Pos {
  row: number;
  col: number;
}

/** grid[row][col]; null means empty (during clear/collapse) or a void cell. */
export type Grid = (Tile | null)[][];

/** mask[row][col] – true where the board has a playable cell (false = hole in the board). */
export type Mask = boolean[][];

/** Remaining ice layers under each cell (0 = none). */
export type IceGrid = number[][];

export type Rng = () => number;

export interface Run {
  cells: Pos[];
  dir: 'h' | 'v';
  kind: number;
}

export interface MatchGroup {
  cells: Pos[];
  runs: Run[];
  kind: number;
}

export interface ClearedTile {
  tile: Tile;
  pos: Pos;
}

export interface Blast {
  special: Exclude<Special, 'none'>;
  pos: Pos;
  kind: number;
}

/** Outcome of one clear step (before gravity). */
export interface ClearStep {
  grid: Grid;
  cleared: ClearedTile[];
  /** Special gems created in-place by this step (they reuse an existing tile id). */
  created: ClearedTile[];
  /** Locked gems whose chain was broken this step (they stay on the board). */
  unlocked: ClearedTile[];
  blasts: Blast[];
  groups: MatchGroup[];
}

export interface CollapseResult {
  grid: Grid;
  /** Newly spawned tiles and the virtual row (above the board) they fall from. */
  spawned: { tile: Tile; pos: Pos; fromRow: number }[];
  /** Largest fall distance in rows – used to time the fall animation. */
  maxDrop: number;
}
