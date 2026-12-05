import type { GameMeta } from '@/shell/types';
import preview from './preview.gif';

/** Library listing for Space Ranger. Kept tiny so the shell can import it without loading the game. */
export const meta: GameMeta = {
  id: 'space-ranger',
  title: 'Space Ranger',
  tagline: 'Explore the galaxy, hunt pirates',
  description:
    'Fly a ranger ship through 28 star systems in full 3D. Chart the galaxy, survey planets and hunt pirates: the less safe the system, the more of them there are, and the bigger the bounty.',
  tags: ['3D flight', 'Exploration', 'Mouse + keyboard'],
  accent: '#5ff3f0',
  preview,
};
