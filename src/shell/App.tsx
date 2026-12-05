/**
 * Galaxy Games shell: the library home page plus a GameWindow for each game that has been opened.
 *
 * The library itself is light: each card shows a preview GIF, and no game code is downloaded until
 * the player opens that game. An opened game then stays mounted (hidden behind its card) so it
 * keeps its state, and opening it again just grows it back to full screen (see GameWindow.tsx).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { GAMES, findGame } from './games';
import { GameWindow } from './GameWindow';
import { Library } from './Library';
import { loadHistory, orderGames, recordPlay } from './playHistory';
import { Starfield } from './Starfield';
import { useRoute } from './useRoute';
import './touch'; // start detecting touch-only devices (sets html.gg-touch)
import './shell.css';

export function App() {
  const { playing, open, close } = useRoute();
  const current = findGame(playing);
  const [slots, setSlots] = useState<Record<string, HTMLElement | null>>({});
  // Ids of every game opened so far: only these are downloaded and mounted.
  const [loaded, setLoaded] = useState<string[]>(() => (current ? [current.id] : []));

  if (current && !loaded.includes(current.id)) setLoaded([...loaded, current.id]);

  // Cards are ordered by play history: last played first, then most played. Opening a game counts
  // as a play; the library is hidden while it's open, so the reshuffle happens out of sight.
  const [history, setHistory] = useState(loadHistory);
  const currentId = current?.id;
  useEffect(() => {
    if (currentId) setHistory((h) => recordPlay(h, currentId));
  }, [currentId]);
  const ordered = useMemo(() => orderGames(GAMES, history), [history]);

  const registerSlot = useCallback((id: string, el: HTMLElement | null) => {
    setSlots((s) => (s[id] === el ? s : { ...s, [id]: el }));
  }, []);

  useEffect(() => {
    document.title = current ? `${current.title} · Galaxy Games` : 'Galaxy Games';
    document.documentElement.classList.toggle('gg-playing', !!current);
    if (!current) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [current, close]);

  return (
    <>
      <Starfield paused={!!current} />
      <Library games={ordered} onPlay={open} registerSlot={registerSlot} hidden={!!current} />
      {GAMES.filter((g) => loaded.includes(g.id)).map((g) => (
        <GameWindow key={g.id} game={g} slot={slots[g.id] ?? null} open={current?.id === g.id} onExit={close} />
      ))}
    </>
  );
}
