import type { GameMeta } from '@/shell/types';
import preview from './preview.gif';

/** Library listing for Space Shooter. Kept tiny so the shell can import it without loading the game. */
export const meta: GameMeta = {
  id: 'space-shooter',
  title: 'Space Shooter',
  tagline: 'Vertical-scrolling blaster',
  description:
    'Fly low over enemy space bases, blasting turrets, silos and squadrons. Grab capsules to power up spread shot, laser or homing missiles, then take down each base’s fortress.',
  tags: ['Shooter', '3 stages', 'Touch + keyboard'],
  accent: '#ff7a3d',
  preview,
};
