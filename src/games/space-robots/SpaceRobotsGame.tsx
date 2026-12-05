/**
 * Space Robots inside Galaxy Games: the canvas, the HUD and a back-to-library button.
 * All the gameplay lives in ./engine (plain three.js + TypeScript, no framework).
 */
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { TouchButton, TouchStick } from '@/shell/TouchControls';
import { useTouchMode } from '@/shell/touch';
import type { GameProps } from '@/shell/types';
import { setVirtualKey } from './engine/core/Input';
import { getHud, subscribeHud } from './engine/hud';
import { startGame, type GameHandle } from './engine/start';
import './space-robots.css';

const pad = (n: number) => String(n).padStart(6, '0');

function Hud({ touch }: { touch: boolean }) {
  const hud = useSyncExternalStore(subscribeHud, getHud);
  const start = touch ? 'TAP TO START' : 'PRESS ENTER';
  return (
    <div className="sr-hud">
      <div className="sr-row sr-top">
        <span>SCORE {pad(hud.score)}</span>
        <span>HI {pad(hud.hiScore)}</span>
      </div>

      {hud.screen === 'title' && (
        <div className="sr-message">
          <div className="sr-big">SPACE ROBOTS</div>
          <p>{start}</p>
          <p className="sr-dim">
            {touch ? 'STICK' : 'ARROWS'}&nbsp;&nbsp;MOVE
            <br />
            {touch ? 'BUTTON' : 'SPACE'}&nbsp;&nbsp;FIRE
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
          {hud.showRestartPrompt && <p>{start}</p>}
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

/** Stick directions → arrow keys (8-way; past this much tilt counts as pressed). */
const TILT = 0.35;
function steer(x: number, y: number) {
  setVirtualKey('ArrowLeft', x < -TILT);
  setVirtualKey('ArrowRight', x > TILT);
  setVirtualKey('ArrowUp', y < -TILT);
  setVirtualKey('ArrowDown', y > TILT);
}

/** A tap anywhere on the title / game-over screen is Enter. */
function TapToStart() {
  const hud = useSyncExternalStore(subscribeHud, getHud);
  const show = hud.screen === 'title' || (hud.screen === 'gameover' && hud.showRestartPrompt);
  // The game starts on touch-down, which removes this button before the finger lifts.
  useEffect(() => () => setVirtualKey('Enter', false), [show]);
  if (!show) return null;
  return (
    <button
      className="sr-tap-start"
      aria-label="Start"
      onPointerDown={() => setVirtualKey('Enter', true)}
      onPointerUp={() => setVirtualKey('Enter', false)}
      onPointerCancel={() => setVirtualKey('Enter', false)}
    />
  );
}

function TouchControls() {
  // Let go of everything if the controls disappear mid-press (keyboard used, game closed).
  useEffect(() => () => ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].forEach((k) => setVirtualKey(k, false)), []);
  return (
    <>
      <TouchStick className="sr-stick" onChange={steer} label="Move" />
      <TouchButton className="sr-fire" label="Fire" onDown={() => setVirtualKey('Space', true)} onUp={() => setVirtualKey('Space', false)}>
        FIRE
      </TouchButton>
    </>
  );
}

export function SpaceRobotsGame({ active, visible, onExit }: GameProps) {
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const handle = useRef<GameHandle | null>(null);
  const touch = useTouchMode() && active;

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

  useEffect(() => {
    handle.current?.setTouchControls(touch);
  }, [touch]);

  return (
    <div className="space-robots">
      <div ref={frame} className="sr-frame">
        <canvas ref={canvas} />
        <Hud touch={touch} />
        {touch && <TapToStart />}
      </div>
      {touch && <TouchControls />}
      <button className="sr-exit" onClick={onExit} aria-label="Back to the game library" title="Game library (Esc)">
        ⌂ LIBRARY
      </button>
    </div>
  );
}
