/** Top-level component. The heavy WebGL scene is code-split so the HUD appears instantly. */
import { Suspense, lazy, useEffect } from 'react';
import type { GameProps } from '@/shell/types';
import { useGame } from '@/games/gem-cascade/store/gameStore';
import { Callout, EndModal, Hud, ThemeVars } from './hud/Hud';
import { EdgeFlash } from './hud/EdgeFlash';
import { HighScores } from './hud/HighScores';
import { ScoreSparks } from './hud/ScoreSparks';
import { MusicController } from './MusicController';
import '../styles/globals.css';
import { ShellContext } from './shellContext';

const GameScene = lazy(() => import('./three/GameScene'));

export function GameRoot({ active, visible, onExit }: GameProps) {
  useEffect(() => {
    // `?debug` exposes the store for console tinkering and automated browser tests.
    if (new URLSearchParams(location.search).has('debug')) Object.assign(window, { gameStore: useGame });
  }, []);

  return (
    <ShellContext.Provider value={{ onExit }}>
      <div className="gem-cascade">
        <main className="game">
          <ThemeVars />
          <MusicController active={active} />
          {/* Full-window canvas; the camera fits the board into the space below the HUD. */}
          <div className="stage">
            <Suspense fallback={<div className="loading">Warping in…</div>}>
              <GameScene visible={visible} />
            </Suspense>
          </div>
          <Hud />
          <div className="callout-area">
            <Callout />
          </div>
          <EdgeFlash />
          <ScoreSparks />
          <EndModal />
          <HighScores />
        </main>
      </div>
    </ShellContext.Provider>
  );
}
