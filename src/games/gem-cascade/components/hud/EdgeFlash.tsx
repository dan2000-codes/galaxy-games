/**
 * A coloured flash around the edges of the screen on big explosions. Only the edges light up, so
 * the board in the middle never gets washed out.
 */
import { useEffect, useRef } from 'react';
import { EXPLOSION, fxScale } from '@/games/gem-cascade/config';
import { fx } from '@/games/gem-cascade/fx/fxBus';

export function EdgeFlash() {
  const el = useRef<HTMLDivElement>(null);
  useEffect(
    () =>
      fx.subscribe((e) => {
        if (e.type !== 'impact') return;
        const strength = EXPLOSION.edgeFlash[e.power] * fxScale();
        if (!strength || !el.current) return;
        setTimeout(() => {
          const node = el.current;
          if (!node) return;
          node.style.setProperty('--flash', e.color);
          node.animate([{ opacity: strength }, { opacity: 0 }], { duration: 300 + e.power * 80, easing: 'ease-out' });
        }, e.delayMs);
      }),
    [],
  );
  return <div ref={el} className="edge-flash" aria-hidden />;
}
