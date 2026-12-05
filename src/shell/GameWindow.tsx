/**
 * Hosts one game that the player has opened. The game is always rendered at full-window size; when
 * closed it is scaled down with a CSS transform so it lines up with its card's screen, where it
 * sits hidden behind the card's preview GIF. Opening animates the transform back to identity, so
 * the game grows out of its card to fill the screen; closing shrinks it back into the card.
 *
 * The first time a game opens, its code is still downloading while it grows: the Suspense fallback
 * shows the card's preview GIF, so the card appears to simply zoom up and then come to life.
 *
 * Rendered in a portal on <body> so no ancestor transform or overflow can interfere.
 */
import { Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState, type TransitionEvent } from 'react';
import { createPortal } from 'react-dom';
import type { GameEntry } from './types';

const MS = 650;
const EASE = 'cubic-bezier(0.22, 0.9, 0.24, 1)';
/** Card screen corner radius in screen pixels (matches .gg-screen in shell.css). */
const RADIUS = 14;

interface Props {
  game: GameEntry;
  /** The card element the closed game lines up with. */
  slot: HTMLElement | null;
  open: boolean;
  onExit: () => void;
}

export function GameWindow({ game, slot, open, onExit }: Props) {
  const layer = useRef<HTMLDivElement>(null);
  const animating = useRef(false);
  const animTimer = useRef(0);
  const prevOpen = useRef<boolean | null>(null);
  // `raised` keeps the layer above the library while it grows, and until it has fully shrunk back.
  // It also tells the game whether it is on screen at all.
  const [raised, setRaised] = useState(open);

  /** Writes the layer's size and transform straight to the DOM (cheap enough to run on every scroll). */
  const place = useCallback(
    (animate: boolean, asOpen = open) => {
      const el = layer.current;
      if (!el) return;
      const W = window.innerWidth;
      const H = window.innerHeight;
      el.style.width = `${W}px`;
      el.style.height = `${H}px`;
      let transform = 'translate(0px, 0px) scale(1)';
      let radius = 0;
      if (!asOpen && slot) {
        // Fit the whole window into the card's screen, centred (letterboxed if the aspects differ).
        const b = slot.getBoundingClientRect();
        const s = Math.min(b.width / W, b.height / H) || 0.0001;
        transform = `translate(${b.left + (b.width - W * s) / 2}px, ${b.top + (b.height - H * s) / 2}px) scale(${s})`;
        radius = RADIUS / s;
      }
      el.style.transition = animate ? `transform ${MS}ms ${EASE}, border-radius ${MS}ms ${EASE}` : 'none';
      el.style.transform = transform;
      el.style.borderRadius = `${radius}px`;
    },
    [open, slot],
  );

  const finishAnimation = useCallback(() => {
    window.clearTimeout(animTimer.current);
    animating.current = false;
    if (!open) setRaised(false);
    place(false); // re-sync in case the window changed size mid-animation
  }, [open, place]);

  // Open / close. Animate from / to the card whenever there is one to animate from.
  useLayoutEffect(() => {
    const was = prevOpen.current;
    prevOpen.current = open;
    if (was === open) {
      // Only the card moved (or it just registered): follow it.
      if (!animating.current) place(false);
      return;
    }
    const animate = !!slot;
    if (open) setRaised(true);
    if (was === null && open && animate) {
      // Just opened for the first time: start inside the card, then grow from there.
      place(false, false);
      layer.current?.getBoundingClientRect(); // flush the start position so the transition runs
    }
    animating.current = animate;
    place(animate);
    if (animate) {
      // transitionend can be skipped (tab hidden, nothing to animate): don't get stuck.
      window.clearTimeout(animTimer.current);
      animTimer.current = window.setTimeout(finishAnimation, MS + 150);
    } else if (!open) setRaised(false);
  }, [open, slot, place, finishAnimation]);

  useEffect(() => () => window.clearTimeout(animTimer.current), []);

  // Keep the closed game glued to its card while the library scrolls or the window resizes.
  useEffect(() => {
    const follow = () => {
      if (!animating.current) place(false);
    };
    const ro = new ResizeObserver(follow);
    if (slot) ro.observe(slot);
    window.addEventListener('resize', follow);
    window.addEventListener('scroll', follow, { capture: true, passive: true });
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', follow);
      window.removeEventListener('scroll', follow, { capture: true });
    };
  }, [slot, place]);

  const onTransitionEnd = (e: TransitionEvent) => {
    if (e.target === layer.current && e.propertyName === 'transform') finishAnimation();
  };

  const { Component } = game;
  return createPortal(
    <div
      ref={layer}
      className={`gg-window${raised ? ' raised' : ''}${open ? ' open' : ''}`}
      // Closed, the game is hidden behind its card: no clicks, no focus, hidden from screen readers.
      inert={!open}
      aria-hidden={!open}
      onTransitionEnd={onTransitionEnd}
    >
      <Suspense
        fallback={
          <div className="gg-window-loading" style={{ backgroundImage: `url("${game.preview}")` }}>
            <span>Loading {game.title}…</span>
          </div>
        }
      >
        <Component active={open} visible={raised} onExit={onExit} />
      </Suspense>
    </div>,
    document.body,
  );
}
