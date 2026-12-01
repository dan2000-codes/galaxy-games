/**
 * Tiny hash router: `#/play/<game-id>` = playing that game, anything else = the library.
 * Hash URLs work everywhere, including the single-file build opened from disk (file://),
 * and the browser Back button returns to the library.
 */
import { useCallback, useEffect, useState } from 'react';

const parse = () => location.hash.match(/^#\/play\/([\w-]+)/)?.[1] ?? null;

export function useRoute() {
  const [playing, setPlaying] = useState<string | null>(parse);

  useEffect(() => {
    const sync = () => setPlaying(parse());
    window.addEventListener('popstate', sync);
    window.addEventListener('hashchange', sync);
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener('hashchange', sync);
    };
  }, []);

  const open = useCallback((id: string) => {
    history.pushState({ fromLibrary: true }, '', `#/play/${id}`);
    setPlaying(id);
  }, []);

  const close = useCallback(() => {
    // Opened from the library → step back, so Back/Forward behave naturally.
    // Arrived via a direct link → replace, so Back doesn't jump straight into the game again.
    if ((history.state as { fromLibrary?: boolean } | null)?.fromLibrary) history.back();
    else {
      history.replaceState(null, '', location.pathname + location.search);
      setPlaying(null);
    }
  }, []);

  return { playing, open, close };
}
