/**
 * Connects game state to the audio:
 *  - silent while the game is a library preview; music + space ambience start when it is opened
 *    (and stop again when the player goes back to the library)
 *  - music: rising pressure as moves are used up → higher key + faster tempo;
 *    fades out on win / lose and restarts when a new level begins
 *  - ambience: plays continuously; swells with cascade "heat"
 */
import { useEffect } from 'react';
import { MUSIC } from '@/games/gem-cascade/config';
import { getAudio, unlockAudio } from '@/games/gem-cascade/audio/context';
import { ambience } from '@/games/gem-cascade/audio/ambience';
import { music } from '@/games/gem-cascade/audio/music';
import { fx } from '@/games/gem-cascade/fx/fxBus';
import { useGame, type GameState } from '@/games/gem-cascade/store/gameStore';

const ended = (s: GameState) => s.phase === 'won' || s.phase === 'lost';

function sync(s: GameState) {
  music.setPressure(1 - s.movesLeft / s.movesTotal, s.movesLeft <= MUSIC.urgentMoves);
}

export function MusicController({ active }: { active: boolean }) {
  useEffect(() => {
    if (new URLSearchParams(location.search).has('debug')) Object.assign(window, { gameMusic: music, gameAmbience: ambience, gameAudio: getAudio });
  }, []);

  useEffect(() => {
    if (!active) return;

    // Opening the game is usually a click, so audio is already allowed. If the page was loaded
    // straight into the game (e.g. a bookmarked #/play link), the browser keeps audio blocked
    // until the first tap/key, so resume it then.
    unlockAudio();
    const resume = () => unlockAudio();
    window.addEventListener('pointerdown', resume, { once: true });
    window.addEventListener('keydown', resume, { once: true });

    music.arm();
    ambience.arm();
    ambience.start();
    sync(useGame.getState());
    if (!ended(useGame.getState())) music.start();

    const unsubscribe = useGame.subscribe((s, prev) => {
      sync(s);
      if (ended(s) && !ended(prev)) music.stop();
      else if (!ended(s) && ended(prev)) music.start();
      // Restarting a level mid-game resets pressure; start() is a no-op if already playing.
      else if (s.level !== prev.level || s.movesLeft > prev.movesLeft) music.start();
    });

    const unsubscribeFx = fx.subscribe((e) => {
      if (e.type === 'heat') ambience.setHeat(Math.min(1, e.level * 0.25));
    });

    return () => {
      window.removeEventListener('pointerdown', resume);
      window.removeEventListener('keydown', resume);
      unsubscribe();
      unsubscribeFx();
      music.stop();
      ambience.stop();
    };
  }, [active]);

  return null;
}
