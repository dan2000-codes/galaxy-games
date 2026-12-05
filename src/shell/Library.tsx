/** The home page: a library of game cards. Each card's "screen" shows the game's preview GIF; clicking it opens the game. */
import { useMemo, type CSSProperties } from 'react';
import type { GameEntry } from './types';

interface Props {
  games: GameEntry[];
  onPlay: (id: string) => void;
  registerSlot: (id: string, el: HTMLElement | null) => void;
  /** true while a game fills the screen. */
  hidden: boolean;
}

export function Library({ games, onPlay, registerSlot, hidden }: Props) {
  // One stable ref callback per game. An inline arrow would be a new function each render, so React
  // would detach + reattach it every time, and since registering sets state, that loops forever.
  const slotRefs = useMemo(
    () => Object.fromEntries(games.map((g) => [g.id, (el: HTMLElement | null) => registerSlot(g.id, el)])),
    [games, registerSlot],
  );

  return (
    <div className="gg-library" inert={hidden} aria-hidden={hidden}>
      <header className="gg-header">
        <div className="gg-logo" aria-hidden>
          <span className="gg-logo-planet" />
        </div>
        <div>
          <h1>Galaxy Games</h1>
          <p className="gg-subtitle">An arcade at the edge of the universe</p>
        </div>
      </header>

      <section aria-labelledby="gg-library-title">
        <h2 id="gg-library-title" className="gg-section-title">
          Library <span>{games.length} {games.length === 1 ? 'game' : 'games'}</span>
        </h2>
        <div className="gg-grid">
          {games.map((g) => (
            <article key={g.id} className="gg-card" style={{ '--card-accent': g.accent } as CSSProperties}>
              {/* The game grows out of (and shrinks back into) this screen. */}
              <button
                ref={slotRefs[g.id]}
                className="gg-screen"
                onClick={() => onPlay(g.id)}
                aria-label={`Play ${g.title}`}
              >
                <img className="gg-preview" src={g.preview} alt="" decoding="async" />
                <span className="gg-play">▶ Play</span>
              </button>
              <div className="gg-info">
                <h3>{g.title}</h3>
                <p className="gg-tagline">{g.tagline}</p>
                <p className="gg-desc">{g.description}</p>
                <ul className="gg-tags">
                  {g.tags.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
              </div>
            </article>
          ))}

          <article className="gg-card gg-soon" aria-label="More games coming soon">
            <div className="gg-screen gg-screen-empty">
              <span className="gg-soon-orbit" aria-hidden>
                <span />
              </span>
            </div>
            <div className="gg-info">
              <h3>More games</h3>
              <p className="gg-tagline">Warping in soon</p>
              <p className="gg-desc">New games appear here as they're added to the library.</p>
            </div>
          </article>
        </div>
      </section>
    </div>
  );
}
