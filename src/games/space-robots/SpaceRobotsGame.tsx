/**
 * Space Robots inside Galaxy Games: the canvas, the HUD and a back-to-library button.
 * All the gameplay lives in ./engine (plain three.js + TypeScript, no framework).
 */
import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { GameProps } from '@/shell/types';
import { getHud, subscribeHud } from './engine/hud';
import { startGame, type GameHandle } from './engine/start';
import './space-robots.css';

const pad = (n: number) => String(n).padStart(6, '0');

function Hud() {
  const hud = useSyncExternalStore(subscribeHud, getHud);
  return (
    <div className="sr-hud">
      <div className="sr-row sr-top">
        <span>SCORE {pad(hud.score)}</span>
        <span>HI {pad(hud.hiScore)}</span>
      </div>

      {hud.screen === 'title' && (
        <div className="sr-message">
          <div className="sr-big">SPACE ROBOTS</div>
          <p>PRESS ENTER</p>
          <p className="sr-dim">
            ARROWS&nbsp;&nbsp;MOVE
            <br />
            SPACE&nbsp;&nbsp;FIRE
          </p>
          <p className="sr-dim">
            ONE SHOT AT A TIME:
            <br />
            FIRING AGAIN CANCELS IT
          </p>
        </div>
      )}
      {hud.screen === 'intro' && (
        <div className="sr-message">
          <div>{hud.missionLabel}</div>
          <div className="sr-big">{hud.missionTitle}</div>
          <p>RANK {hud.rank}</p>
        </div>
      )}
      {hud.screen === 'gameover' && (
        <div className="sr-message">
          <div className="sr-big">GAME OVER</div>
          {hud.showRestartPrompt && <p>PRESS ENTER</p>}
        </div>
      )}

      {hud.lives !== null && (
        <div className="sr-row sr-bottom">
          <span>SHIPS {hud.lives}</span>
          <span>RANK {hud.rank}</span>
        </div>
      )}
    </div>
  );
}

export function SpaceRobotsGame({ active, visible, onExit }: GameProps) {
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const handle = useRef<GameHandle | null>(null);

  // Start once; stopping on unmount removes the loop and listeners.
  useEffect(() => {
    handle.current = startGame(canvas.current!, frame.current!);
    return () => {
      handle.current?.stop();
      handle.current = null;
    };
  }, []);

  // Keyboard and sound only while the game fills the screen.
  useEffect(() => {
    handle.current?.setActive(active);
  }, [active]);

  useEffect(() => {
    handle.current?.setVisible(visible);
  }, [visible]);

  return (
    <div className="space-robots">
      <div ref={frame} className="sr-frame">
        <canvas ref={canvas} />
        <Hud />
      </div>
      <button className="sr-exit" onClick={onExit} aria-label="Back to the game library" title="Game library (Esc)">
        ⌂ LIBRARY
      </button>
    </div>
  );
}
