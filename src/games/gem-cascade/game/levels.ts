/**
 * Level definitions. Each layout is drawn TOP ROW FIRST, exactly as it appears on screen.
 *
 *   .  hole (no cell)          o  normal cell
 *   i  ice (1 layer)           I  thick ice (2 layers)
 *   L  locked gem              K  locked gem on ice
 *
 * To win, reach the target score AND clear all ice. After the last defined level the list
 * repeats with higher targets.
 */
import { THEMES } from '@/games/gem-cascade/config';
import type { IceGrid, Mask, Pos } from './types';

export interface LevelDef {
  name: string;
  layout: string[];
  moves: number;
  target: number;
  /** Index into THEMES; defaults to cycling by level number. */
  theme?: number;
}

export const LEVELS: LevelDef[] = [
  {
    name: 'First Contact',
    moves: 20,
    target: 1500,
    layout: ['oooooooo', 'oooooooo', 'oooooooo', 'oooooooo', 'oooooooo', 'oooooooo', 'oooooooo', 'oooooooo'],
  },
  {
    name: 'Frost Ring',
    moves: 22,
    target: 1800,
    layout: ['..oooo..', '.oooooo.', 'oooooooo', 'ooiiiioo', 'ooiiiioo', 'oooooooo', '.oooooo.', '..oooo..'],
  },
  {
    name: 'Chained Asteroids',
    moves: 22,
    target: 2200,
    layout: ['oooooooo', 'oLooooLo', 'oooooooo', 'ooo..ooo', 'ooo..ooo', 'oooooooo', 'oLooooLo', 'oooooooo'],
  },
  {
    name: 'Hourglass Nebula',
    moves: 24,
    target: 2400,
    layout: ['oooooooo', '.oooooo.', '..oIIo..', '...oo...', '..oooo..', '.oiooio.', 'oooooooo', 'oooooooo'],
  },
  {
    name: 'Cryo Vault',
    moves: 28,
    target: 2600,
    layout: ['iiiiiiii', 'iooooooi', 'ioLooLoi', 'iooIIooi', 'iooIIooi', 'ioLooLoi', 'iooooooi', 'iiiiiiii'],
  },
  {
    name: 'Diamond Star',
    moves: 26,
    target: 2600,
    layout: ['...oo...', '..oooo..', '.ooiioo.', 'oooKKooo', 'oooKKooo', '.ooiioo.', '..oooo..', '...oo...'],
  },
];

export interface BuiltLevel {
  def: LevelDef;
  number: number;
  rows: number;
  cols: number;
  mask: Mask;
  ice: IceGrid;
  locked: Pos[];
  target: number;
  theme: number;
}

/** Parse a level's layout into grid data (row 0 = bottom). */
export function buildLevel(n: number): BuiltLevel {
  const idx = (n - 1) % LEVELS.length;
  const loop = Math.floor((n - 1) / LEVELS.length);
  const def = LEVELS[idx];
  const lines = def.layout.slice().reverse();
  const rows = lines.length;
  const cols = Math.max(...lines.map((l) => l.length));
  const mask: Mask = [];
  const ice: IceGrid = [];
  const locked: Pos[] = [];
  lines.forEach((line, row) => {
    mask.push([]);
    ice.push([]);
    for (let col = 0; col < cols; col++) {
      const ch = line[col] ?? '.';
      mask[row].push(ch !== '.');
      ice[row].push(ch === 'i' || ch === 'K' ? 1 : ch === 'I' ? 2 : 0);
      if (ch === 'L' || ch === 'K') locked.push({ row, col });
    }
  });
  return {
    def,
    number: n,
    rows,
    cols,
    mask,
    ice,
    locked,
    target: Math.round((def.target * (1 + loop * 0.5)) / 100) * 100,
    theme: def.theme ?? (n - 1) % THEMES.length,
  };
}
