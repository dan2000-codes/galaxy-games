import type { GameMeta } from '@/shell/types';
import preview from './preview.gif';

/** Library listing for Star Ball. Kept tiny so the shell can import it without loading the game. */
export const meta: GameMeta = {
  id: 'star-ball',
  title: 'Star Ball',
  tagline: 'Neon space pinball',
  description:
    'A glowing pinball machine at the edge of the galaxy. Light S·T·A·R, drop the constellation, feed the black hole and set off a Supernova multiball for jackpots.',
  tags: ['Pinball', 'Multiball', 'Touch + keyboard'],
  accent: '#ff4fd8',
  preview,
};
