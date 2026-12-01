/** Mapping between grid coordinates and Three.js world space (1 unit per cell, board centred on origin). */
import { BOARD } from '@/games/gem-cascade/config';
import type { Pos } from './types';

export const worldX = (col: number) => col - (BOARD.cols - 1) / 2;
export const worldY = (row: number) => row - (BOARD.rows - 1) / 2;
export const toWorld = (p: Pos) => ({ x: worldX(p.col), y: worldY(p.row) });
