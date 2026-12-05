import type { GameMeta } from '@/shell/types';
import preview from './preview.gif';

/** Library listing for Moon Rescue. Kept tiny so the shell can import it without loading the game. */
export const meta: GameMeta = {
  id: 'moon-rescue',
  title: 'Moon Rescue',
  tagline: 'Land, rescue, fly home',
  description:
    'Drop from the mothership through a drifting rock belt, touch down gently on a landing pad and pick up a stranded astronaut. On the way back the rocks hatch into aliens that shoot: blast your way up and dock to bring them home.',
  tags: ['Arcade', 'Waves', 'Touch + keyboard'],
  accent: '#9fb4ff',
  preview,
};
