import type { GameMeta } from '@/shell/types';
import preview from './preview.gif';

/** Library listing for Gem Cascade. Kept tiny so the shell can import it without loading the game. */
export const meta: GameMeta = {
  id: 'gem-cascade',
  title: 'Gem Cascade',
  tagline: 'Match-3 across the cosmos',
  description: 'Swap planets, stars and black holes to line up three or more. Chain cascades, build supernovas and clear six sectors of deep space.',
  tags: ['Puzzle', 'Match-3', '6 sectors'],
  accent: '#ff4fd8',
  preview,
};
