/**
 * Star Ball inside Galaxy Games: the 3D machine (WebGL), the display and effects layered over it
 * (2D canvas), and a few buttons. All the gameplay lives in ./engine.
 */
import { useEffect, useRef, useState } from 'react';
import { useTouchMode } from '@/shell/touch';
import type { GameProps } from '@/shell/types';
import { loadMuted } from './engine/audio';
import { startGame, type GameHandle } from './engine/start';
import './star-ball.css';

export function StarBallGame({ active, visible, onExit }: GameProps) {
  const root = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const gl = useRef<HTMLCanvasElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const handle = useRef<GameHandle | null>(null);
  const [muted, setMuted] = useState(loadMuted);
  const touch = useTouchMode() && active;

  useEffect(() => {
    handle.current = startGame(gl.current!, canvas.current!, frame.current!, root.current!);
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
    <div ref={root} className="star-ball">
      <div ref={frame} className="sb-frame">
        <canvas ref={gl} className="sb-gl" />
        <canvas ref={canvas} className="sb-2d" />
        <div className="sb-left">
          <button className="sb-btn" onClick={onExit} aria-label="Back to the game library" title="Game library (Esc)">
            ‹
          </button>
        </div>
        <div className="sb-right">
          <button className="sb-btn" onClick={() => handle.current?.togglePause()} aria-label="Pause" title="Pause (P)">
            ❚❚
          </button>
          <button className="sb-btn" onClick={toggleMute} aria-label={muted ? 'Unmute' : 'Mute'}>
            {muted ? '🔇' : '🔊'}
          </button>
        </div>
      </div>
    </div>
  );
}
