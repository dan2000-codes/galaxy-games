/**
 * The game library. To add a game:
 *   1. create src/games/<id>/ with a default-exported component that takes GameProps (./types.ts)
 *      and a small meta.ts describing it
 *   2. add one line below
 */
import { lazy } from 'react';
import type { GameEntry } from './types';
import { meta as gemCascade } from '@/games/gem-cascade/meta';
import { meta as moonRescue } from '@/games/moon-rescue/meta';
import { meta as spaceRanger } from '@/games/space-ranger/meta';
import { meta as spaceRobots } from '@/games/space-robots/meta';
import { meta as spaceShooter } from '@/games/space-shooter/meta';
import { meta as starBall } from '@/games/star-ball/meta';

export const GAMES: GameEntry[] = [
  { ...gemCascade, Component: lazy(() => import('@/games/gem-cascade')) },
  { ...spaceRanger, Component: lazy(() => import('@/games/space-ranger')) },
  { ...spaceRobots, Component: lazy(() => import('@/games/space-robots')) },
  { ...spaceShooter, Component: lazy(() => import('@/games/space-shooter')) },
  { ...starBall, Component: lazy(() => import('@/games/star-ball')) },
  { ...moonRescue, Component: lazy(() => import('@/games/moon-rescue')) },
];

export const findGame = (id: string | null) => GAMES.find((g) => g.id === id) ?? null;
