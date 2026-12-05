/**
 * Space Ranger inside Galaxy Games: the WebGL canvas, the 2D overlay canvas, and the React UI.
 * Gameplay lives in ./engine (three.js), rules in ./logic (pure, tested), UI state in ./store.
 */
import { useEffect, useRef, useState } from 'react';
import { useTouchMode } from '@/shell/touch';
import type { GameProps } from '@/shell/types';
import { Engine } from './engine/Engine';
import { useRanger } from './store';
import { EngineContext } from './ui/engineContext';
import { GalaxyMap } from './ui/GalaxyMap';
import { FlightHud, Messages, TopBar } from './ui/Hud';
import { DeadPanel, DockPanel, HelpPanel, TitleScreen } from './ui/Panels';
import { TouchControls } from './ui/TouchControls';
import './space-ranger.css';

export function SpaceRangerGame({ active, visible, onExit }: GameProps) {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const overlay = useRef<HTMLCanvasElement>(null);
  const [engine, setEngine] = useState<Engine | null>(null);
  const { screen, mapOpen, helpOpen } = useRanger();
  const touch = useTouchMode() && active;

  useEffect(() => {
    const e = new Engine(root.current!, canvas.current!, overlay.current!);
    setEngine(e);
    if (new URLSearchParams(location.search).has('debug')) Object.assign(window, { rangerEngine: e, rangerStore: useRanger });
    return () => e.dispose();
  }, []);

  useEffect(() => {
    engine?.setActive(active);
  }, [engine, active]);

  useEffect(() => {
    engine?.setVisible(visible);
  }, [engine, visible]);

  useEffect(() => {
    engine?.setTouchLayout(touch);
  }, [engine, touch]);

  return (
    <EngineContext.Provider value={engine}>
      <div ref={root} className={`space-ranger screen-${screen}${touch ? ' touch' : ''}`}>
        <canvas ref={canvas} className="sr-canvas" />
        <canvas ref={overlay} className="sr-overlay" />
        {screen === 'flight' && <FlightHud />}
        {touch && screen === 'flight' && !mapOpen && !helpOpen && <TouchControls />}
        {screen === 'title' && <TitleScreen />}
        {screen === 'docked' && !mapOpen && <DockPanel />}
        {screen === 'dead' && <DeadPanel />}
        {mapOpen && <GalaxyMap />}
        {helpOpen && <HelpPanel />}
        <Messages />
        {screen !== 'title' && <TopBar onExit={onExit} />}
        {screen === 'title' && (
          <button className="sr-btn small sr-title-exit" onClick={onExit} title="Back to the Galaxy Games library (Esc)">
            ‹ Library
          </button>
        )}
      </div>
    </EngineContext.Provider>
  );
}
