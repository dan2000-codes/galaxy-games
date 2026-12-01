/**
 * Galaxy Games shell: the library home page plus one GameWindow per game.
 * Every game stays mounted, so its card shows a live, shrunk copy of its start page, and opening
 * it grows that same copy to full screen (see GameWindow.tsx).
 */
import { useCallback, useEffect, useState } from 'react';
import { GAMES, findGame } from './games';
import { GameWindow } from './GameWindow';
import { Library } from './Library';
import { Starfield } from './Starfield';
import { useRoute } from './useRoute';
import './shell.css';

/** Card screens use the window's aspect ratio (within limits) so the preview really is the screen, shrunk. */
function useScreenAspect() {
  useEffect(() => {
    const set = () => {
      const ar = Math.min(1.9, Math.max(0.62, window.innerWidth / window.innerHeight));
      document.documentElement.style.setProperty('--gg-screen-ar', String(ar));
    };
    set();
    window.addEventListener('resize', set);
    return () => window.removeEventListener('resize', set);
  }, []);
}

export function App() {
  const { playing, open, close } = useRoute();
  const current = findGame(playing);
  const [slots, setSlots] = useState<Record<string, HTMLElement | null>>({});
  useScreenAspect();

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
      <Library games={GAMES} onPlay={open} registerSlot={registerSlot} hidden={!!current} />
      {GAMES.map((g) => (
        <GameWindow key={g.id} game={g} slot={slots[g.id] ?? null} open={current?.id === g.id} visible={!current || current.id === g.id} onExit={close} />
      ))}
    </>
  );
}
