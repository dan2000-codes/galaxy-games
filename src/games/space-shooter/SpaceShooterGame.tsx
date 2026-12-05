/**
 * Space Shooter inside Galaxy Games: the canvas, a few buttons, and the BOMB button on tablets.
 * All the gameplay lives in ./engine (plain Canvas 2D + TypeScript, no framework).
 */
import { useEffect, useRef, useState } from 'react';
import { TouchButton } from '@/shell/TouchControls';
import { useTouchMode } from '@/shell/touch';
import type { GameProps } from '@/shell/types';
import { loadMuted } from './engine/audio';
import { startGame, type GameHandle } from './engine/start';
import './space-shooter.css';

export function SpaceShooterGame({ active, visible, onExit }: GameProps) {
  const root = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const handle = useRef<GameHandle | null>(null);
  const [muted, setMuted] = useState(loadMuted);
  const touch = useTouchMode() && active;

  useEffect(() => {
    handle.current = startGame(canvas.current!, frame.current!, root.current!);
    return () => {
      handle.current?.stop();
      handle.current = null;
    };
  }, []);

  useEffect(() => handle.current?.setActive(active), [active]);
  useEffect(() => handle.current?.setVisible(visible), [visible]);
  useEffect(() => handle.current?.setTouch(touch), [touch]);

  const toggleMute = () => {
    setMuted(!muted);
    handle.current?.setMuted(!muted);
  };

  return (
    <div ref={root} className={`space-shooter${touch ? ' touch' : ''}`}>
      <div ref={frame} className="ss-frame">
        <canvas ref={canvas} />
        <button className="ss-btn ss-exit" onClick={onExit} title="Back to the Galaxy Games library (Esc)">
          ‹ Library
        </button>
        <div className="ss-corner">
          <button className="ss-btn" onClick={() => handle.current?.togglePause()} aria-label="Pause" title="Pause (P)">
            ❚❚
          </button>
          <button className="ss-btn" onClick={toggleMute} aria-label={muted ? 'Unmute' : 'Mute'}>
            {muted ? '🔇' : '🔊'}
          </button>
        </div>
      </div>
      {touch && (
        <TouchButton className="ss-bomb" label="Bomb" onDown={() => handle.current?.bomb()}>
          Bomb
        </TouchButton>
      )}
    </div>
  );
}
