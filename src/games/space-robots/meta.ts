import type { GameMeta } from '@/shell/types';
import preview from './preview.gif';

/** Library listing for Space Robots. Kept tiny so the shell can import it without loading the game. */
export const meta: GameMeta = {
  id: 'space-robots',
  title: 'Space Robots',
  tagline: 'Retro arcade shooter',
  description:
    'Hold off marching robot grids, swooping squadrons and a 3D vortex, then break through the Command Carrier’s spinning shields. One shot on screen at a time.',
  tags: ['Shooter', 'Arcade', 'Keyboard'],
  accent: '#ffdd33',
  preview,
};
