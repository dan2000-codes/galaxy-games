/** DOM overlay: level / score / moves / ice goal, cascade callouts, and the end-of-level modal. */
import { useEffect, useRef, useState } from 'react';
import { THEMES } from '@/games/gem-cascade/config';
import { useGame } from '@/games/gem-cascade/store/gameStore';
import { useShell } from '../shellContext';

/** Smoothly counts a number up to its new value. */
function useCountUp(value: number, ms = 500) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const tick = () => {
      const t = Math.min(1, (performance.now() - start) / ms);
      const v = Math.round(a + (value - a) * (1 - Math.pow(1 - t, 3)));
      from.current = v;
      setShown(v);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return shown;
}

function Stat({ label, value, done }: { label: string; value: string | number; done?: boolean }) {
  return (
    <div className={`stat${done ? ' done' : ''}`}>
      <span className="stat-label">{label}</span>
      <span className="stat-value">{value}</span>
    </div>
  );
}

export function Hud() {
  const { level, levelName, score, target, movesLeft, iceLeft, iceTotal, best, muted, musicOn, toggleMute, toggleMusic, startLevel, setScoresOpen } =
    useGame();
  const { onExit } = useShell();
  const shownScore = useCountUp(score);
  const progress = Math.min(1, shownScore / target);

  return (
    <header className="hud">
      <div className="hud-title">
        <button className="hud-back" onClick={onExit} title="Back to the Galaxy Games library (Esc)">
          ‹ Library
        </button>
        Level {level} · <span>{levelName}</span>
        {best > 0 && <em className="hud-best"> · Best {best.toLocaleString()}</em>}
      </div>
      <div className="hud-row">
        <Stat label="Score" value={shownScore.toLocaleString()} />
        <Stat label="Moves" value={movesLeft} />
        {iceTotal > 0 && <Stat label="Ice" value={iceLeft > 0 ? iceLeft : '✓'} done={iceLeft === 0} />}
        <div className="hud-buttons">
          <button onClick={() => setScoresOpen(true)} aria-label="High scores" title="High scores">🏆</button>
          <button onClick={toggleMusic} aria-label={musicOn ? 'Music and space drone off' : 'Music and space drone on'} title="Music & space drone" className={musicOn ? '' : 'off'}>🎵</button>
          <button onClick={toggleMute} aria-label={muted ? 'Unmute' : 'Mute'}>{muted ? '🔇' : '🔊'}</button>
          <button onClick={() => startLevel(level)} aria-label="Restart level">↻</button>
        </div>
      </div>
      <div className="progress" data-progress={progress} title={`Target: ${target.toLocaleString()}`}>
        <div className="progress-fill" style={{ transform: `scaleX(${progress})` }} />
        <span className="progress-label">{target.toLocaleString()}</span>
      </div>
    </header>
  );
}

/** Pushes the current level theme into CSS variables so the HUD matches the 3D scene. */
export function ThemeVars() {
  const theme = THEMES[useGame((s) => s.theme)];
  useEffect(() => {
    const root = document.documentElement.style;
    root.setProperty('--bg-1', theme.nebula[0]);
    root.setProperty('--bg-2', theme.nebula[1]);
    root.setProperty('--grid', theme.grid);
    root.setProperty('--accent', theme.accent);
    root.setProperty('--accent-2', theme.accent2);
  }, [theme]);
  return null;
}

export function Callout() {
  const callout = useGame((s) => s.callout);
  if (!callout) return null;
  return (
    <div key={callout.id} className="callout">
      {callout.text}
    </div>
  );
}

export function EndModal() {
  const { phase, level, score, best, newBest, iceLeft, startLevel } = useGame();
  if (phase !== 'won' && phase !== 'lost') return null;
  const won = phase === 'won';
  return (
    <div className="modal-backdrop">
      <div className="modal">
        <h2>{won ? 'Sector Cleared' : 'Out of Moves'}</h2>
        {newBest && <div className="new-best">★ New best! ★</div>}
        <p>
          Score: {score.toLocaleString()}
          {!newBest && best > 0 && <><br />Best: {best.toLocaleString()}</>}
          {!won && iceLeft > 0 && <><br />{iceLeft} ice left to clear</>}
        </p>
        <button className="primary" onClick={() => startLevel(won ? level + 1 : level)}>
          {won ? 'Warp to next sector' : 'Try again'}
        </button>
      </div>
    </div>
  );
}
