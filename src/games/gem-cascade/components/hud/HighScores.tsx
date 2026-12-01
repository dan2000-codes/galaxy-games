/**
 * High-score panel: best score per level (saved in this browser's localStorage), with quick
 * access to replay any unlocked level and a reset.
 */
import { useState } from 'react';
import { LEVELS, buildLevel } from '@/games/gem-cascade/game/levels';
import { useGame } from '@/games/gem-cascade/store/gameStore';

export function HighScores() {
  const { scoresOpen, setScoresOpen, progress, level, startLevel, resetProgress } = useGame();
  const [confirmReset, setConfirmReset] = useState(false);
  if (!scoresOpen) return null;

  const count = Math.max(LEVELS.length, progress.unlocked);
  const rows = Array.from({ length: count }, (_, i) => {
    const n = i + 1;
    const lvl = buildLevel(n);
    return { n, name: lvl.def.name, target: lvl.target, best: progress.bests[n] ?? 0, unlocked: n <= progress.unlocked };
  });
  const total = rows.reduce((s, r) => s + r.best, 0);
  const close = () => {
    setConfirmReset(false);
    setScoresOpen(false);
  };

  return (
    <div className="modal-backdrop" onClick={close}>
      <div className="modal scores" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="High scores">
        <h2>High Scores</h2>
        <p className="scores-note">Saved in this browser.</p>
        <ol className="scores-list">
          {rows.map((r) => (
            <li key={r.n} className={`${r.unlocked ? '' : 'locked'}${r.n === level ? ' current' : ''}`}>
              <span className="scores-level">{r.n}</span>
              <span className="scores-name">{r.unlocked ? r.name : 'Locked sector'}</span>
              <span className={`scores-best${r.best >= r.target ? ' cleared' : ''}`}>{r.best ? r.best.toLocaleString() : '—'}</span>
              <button disabled={!r.unlocked} onClick={() => startLevel(r.n)} aria-label={`Play level ${r.n}`}>
                ▶
              </button>
            </li>
          ))}
        </ol>
        <div className="scores-total">Total: {total.toLocaleString()}</div>
        <div className="scores-actions">
          {confirmReset ? (
            <>
              <span>Erase all scores and progress?</span>
              <button className="danger" onClick={() => (setConfirmReset(false), resetProgress())}>Erase</button>
              <button onClick={() => setConfirmReset(false)}>Keep</button>
            </>
          ) : (
            <>
              <button onClick={() => setConfirmReset(true)}>Reset scores</button>
              <button className="primary" onClick={close}>Close</button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
