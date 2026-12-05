/**
 * Moon Rescue inside Galaxy Games: the canvas, a few buttons, and a stick + FIRE button on tablets.
 * All the gameplay lives in ./engine (plain Canvas 2D + TypeScript, no framework).
 */
import { useEffect, useRef, useState } from 'react';
import { TouchButton, TouchStick } from '@/shell/TouchControls';
import { useTouchMode } from '@/shell/touch';
import type { GameProps } from '@/shell/types';
import { loadMuted } from './engine/audio';
import { startGame, type GameHandle } from './engine/start';
import './moon-rescue.css';

export function MoonRescueGame({ active, visible, onExit }: GameProps) {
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
    <div ref={root} className={`moon-rescue${touch ? ' touch' : ''}`}>
      <div ref={frame} className="mr-frame">
        <canvas ref={canvas} />
        <button className="mr-btn mr-exit" onClick={onExit} title="Back to the Galaxy Games library (Esc)">
          ‹ Library
        </button>
        <div className="mr-corner">
          <button className="mr-btn" onClick={() => handle.current?.togglePause()} aria-label="Pause" title="Pause (P)">
            ❚❚
          </button>
          <button className="mr-btn" onClick={toggleMute} aria-label={muted ? 'Unmute' : 'Mute'}>
            {muted ? '🔇' : '🔊'}
          </button>
        </div>
      </div>
      {touch && (
        <>
          <TouchStick className="mr-stick" label="Steer: push up to thrust, down to launch" onChange={(x, y) => handle.current?.stick(x, y)} />
          <TouchButton className="mr-fire" label="Fire" onDown={() => handle.current?.fire(true)} onUp={() => handle.current?.fire(false)}>
            Fire
          </TouchButton>
        </>
      )}
    </div>
  );
}
