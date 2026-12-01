import { describe, expect, it } from 'vitest';
import {
  collapse,
  createBoard,
  detonate,
  fullMask,
  findMatchGroups,
  findPossibleMove,
  findRuns,
  isValidSwap,
  newTile,
  resolveMatches,
  resolveSpecialSwap,
  shuffle,
  specialForGroup,
  swap,
} from './board';
import { countIce, hitIce } from './obstacles';
import { LEVELS, buildLevel } from './levels';
import { BOARD } from '@/games/gem-cascade/config';
import type { Grid, Special } from './types';

/** Build a grid from strings, top row first (so it reads like the screen). Digits = kinds. */
function grid(...rowsTopFirst: string[]): Grid {
  return rowsTopFirst
    .slice()
    .reverse()
    .map((r) => [...r].map((ch) => (ch === '.' ? null : newTile(Number(ch)))));
}

function seeded(seed = 42) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

describe('createBoard', () => {
  it('has no starting matches and is playable', () => {
    for (let s = 1; s < 20; s++) {
      const g = createBoard(fullMask(8, 8), 6, seeded(s));
      expect(findRuns(g)).toHaveLength(0);
      expect(findPossibleMove(g)).not.toBeNull();
    }
  });
});

describe('matching', () => {
  it('finds horizontal and vertical runs', () => {
    const g = grid('0001', '2341', '5321');
    const runs = findRuns(g);
    expect(runs.map((r) => [r.dir, r.cells.length, r.kind])).toEqual(
      expect.arrayContaining([
        ['h', 3, 0],
        ['v', 3, 1],
      ]),
    );
  });

  it('merges an L shape into one bomb group', () => {
    const g = grid('0123', '0456', '0004');
    const groups = findMatchGroups(g);
    expect(groups).toHaveLength(1);
    expect(groups[0].cells).toHaveLength(5);
    expect(specialForGroup(groups[0])).toBe('bomb');
  });

  it.each<[string, Special]>([
    ['0000', 'lineH'],
    ['00000', 'nova'],
    ['000', 'none'],
  ])('row %s creates %s', (row, special) => {
    const g = grid(row + '1');
    expect(specialForGroup(findMatchGroups(g)[0])).toBe(special);
  });
});

describe('resolveMatches', () => {
  it('clears a match of 3', () => {
    const g = grid('1234', '0005');
    const step = resolveMatches(g)!;
    expect(step.cleared).toHaveLength(3);
    expect(step.grid[0].slice(0, 3)).toEqual([null, null, null]);
  });

  it('creates a special at the swapped position, reusing the tile id', () => {
    const g = grid('1234', '00005');
    const id = g[0][2]!.id;
    const step = resolveMatches(g, [{ row: 0, col: 2 }])!;
    expect(step.cleared).toHaveLength(3);
    expect(step.grid[0][2]).toMatchObject({ id, special: 'lineH', kind: 0 });
  });

  it('chain-reacts through special gems', () => {
    const g = grid('12312', '00034');
    g[1][4] = { ...g[1][4]!, special: 'lineV' }; // not in the match
    g[0][1] = { ...g[0][1]!, special: 'lineH' }; // in the match -> clears row 0 including col 4 ... (col 4 row 0 is '4')
    const step = resolveMatches(g)!;
    // row 0 is cleared entirely (5 cells) – row 1 col 4 is only hit if lineV fires, which it doesn't here
    expect(step.cleared).toHaveLength(5);
    expect(step.blasts.map((b) => b.special)).toEqual(['lineH']);
  });

  it('returns null when nothing matches', () => {
    expect(resolveMatches(grid('012', '120'))).toBeNull();
  });
});

describe('special swaps', () => {
  it('nova destroys every gem of the swapped kind', () => {
    const g = grid('2122', '3212', '1323');
    g[0][0] = { ...g[0][0]!, special: 'nova' };
    expect(isValidSwap(g, { row: 0, col: 0 }, { row: 0, col: 1 })).toBe(true);
    const swapped = swap(g, { row: 0, col: 0 }, { row: 0, col: 1 });
    const step = resolveSpecialSwap(swapped, { row: 0, col: 0 }, { row: 0, col: 1 })!;
    const kinds = step.cleared.map((c) => c.tile.kind);
    expect(kinds.filter((k) => k === 3)).toHaveLength(3);
    expect(kinds.filter((k) => k !== 3 && k !== 1)).toHaveLength(0);
  });
});

describe('collapse', () => {
  it('drops gems and fills from above', () => {
    const g = grid('1', '.', '.', '2');
    const top = g[3][0]!;
    const r = collapse(g, 6, seeded());
    expect(r.grid[1][0]).toBe(top);
    expect(r.grid.every((row) => row[0] !== null)).toBe(true);
    expect(r.spawned).toHaveLength(2);
    expect(r.maxDrop).toBe(2);
    expect(r.spawned[0].fromRow).toBe(4);
  });
});

describe('shuffle', () => {
  it('keeps the same tiles', () => {
    const g = createBoard(fullMask(6, 6), 5, seeded(7));
    const ids = (x: Grid) => x.flat().map((t) => t!.id).sort();
    expect(ids(shuffle(g, seeded(3)))).toEqual(ids(g));
  });
});

describe('board shapes', () => {
  it('leaves holes empty and gravity skips over them', () => {
    // column 0: bottom playable, row 1 is a hole, row 2 playable
    const mask = [[true], [false], [true]];
    const g: Grid = [[null], [null], [newTile(3)]];
    const r = collapse(g, 6, seeded(), mask);
    expect(r.grid[1][0]).toBeNull();
    expect(r.grid[0][0]?.kind).toBe(3); // fell past the hole
    expect(r.grid[2][0]).not.toBeNull(); // refilled
  });

  it('creates boards for every level that respect the mask', () => {
    LEVELS.forEach((_, i) => {
      const lvl = buildLevel(i + 1);
      expect([lvl.rows, lvl.cols]).toEqual([BOARD.rows, BOARD.cols]);
      const g = createBoard(lvl.mask, 6, seeded(i + 1), lvl.locked);
      g.forEach((row, r) => row.forEach((t, c) => expect(!!t).toBe(lvl.mask[r][c])));
      expect(findRuns(g)).toHaveLength(0);
      expect(findPossibleMove(g)).not.toBeNull();
      lvl.locked.forEach((p) => expect(g[p.row][p.col]?.locked).toBe(true));
    });
  });
});

describe('locked gems', () => {
  it('cannot be swapped', () => {
    const g = grid('0102', '1022');
    g[0][1] = { ...g[0][1]!, locked: true };
    expect(isValidSwap(g, { row: 0, col: 1 }, { row: 1, col: 1 })).toBe(false);
  });

  it('first hit breaks the chain instead of clearing the gem', () => {
    const g = grid('1234', '0005');
    const locked = { ...g[0][1]!, locked: true };
    g[0][1] = locked;
    const step = resolveMatches(g)!;
    expect(step.cleared).toHaveLength(2);
    expect(step.unlocked.map((u) => u.tile.id)).toEqual([locked.id]);
    expect(step.grid[0][1]).toMatchObject({ id: locked.id, locked: false });
  });
});

describe('ice', () => {
  it('cracks one layer per hit and counts what is left', () => {
    const ice = [[2, 1, 0]];
    const r = hitIce(ice, [{ row: 0, col: 0 }, { row: 0, col: 0 }, { row: 0, col: 1 }, { row: 0, col: 2 }]);
    expect(r.ice).toEqual([[1, 0, 0]]);
    expect(r.cracked).toHaveLength(2);
    expect(countIce(r.ice)).toBe(1);
  });
});

describe('detonate', () => {
  it('fires specials at the given cells', () => {
    const g = grid('1234', '5012');
    g[0][1] = { ...g[0][1]!, special: 'lineH' };
    const step = detonate(g, [{ row: 0, col: 1 }])!;
    expect(step.cleared).toHaveLength(4);
    expect(step.blasts[0].special).toBe('lineH');
  });
});
