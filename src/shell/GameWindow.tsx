/**
 * Hosts one game. The game is always rendered at full-window size; while it sits in the library
 * it is scaled down with a CSS transform so it lines up with its card's "screen" (a live preview of
 * its start page). Opening it animates the transform back to identity, so the very same game
 * instance grows to fill the screen, and closing shrinks it back into the card.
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
  /** The card element the closed game should line up with. */
  slot: HTMLElement | null;
  open: boolean;
  /** false while a different game is open on top. */
  visible: boolean;
  onExit: () => void;
}

export function GameWindow({ game, slot, open, visible, onExit }: Props) {
  const layer = useRef<HTMLDivElement>(null);
  const animating = useRef(false);
  const first = useRef(true);
  // `raised` keeps the layer above the library while it grows, and until it has fully shrunk back.
  const [raised, setRaised] = useState(open);

  /** Writes the layer's size and transform straight to the DOM (cheap enough to run on every scroll). */
  const place = useCallback(
    (animate: boolean) => {
      const el = layer.current;
      if (!el) return;
      const W = window.innerWidth;
      const H = window.innerHeight;
      el.style.width = `${W}px`;
      el.style.height = `${H}px`;
      let transform = 'translate(0px, 0px) scale(1)';
      let radius = 0;
      if (!open && slot) {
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

  // Open / close. Animate, except on the first render (e.g. the page loaded straight into a game).
  useLayoutEffect(() => {
    const animate = !first.current && !!slot;
    first.current = false;
    if (open) setRaised(true);
    animating.current = animate;
    place(animate);
    if (!animate && !open) setRaised(false);
  }, [open, slot, place]);

  // Keep the preview glued to its card while the library scrolls or the window resizes.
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
    if (e.target !== layer.current || e.propertyName !== 'transform') return;
    animating.current = false;
    if (!open) setRaised(false);
    place(false); // re-sync in case the window changed size mid-animation
  };

  const { Component } = game;
  return createPortal(
    <div
      ref={layer}
      className={`gg-window${raised ? ' raised' : ''}${open ? ' open' : ''}`}
      // While it's a preview the game is only a picture: no clicks, no focus, hidden from screen readers.
      inert={!open}
      aria-hidden={!open}
      onTransitionEnd={onTransitionEnd}
    >
      <Suspense fallback={<div className="gg-window-loading">Loading {game.title}…</div>}>
        <Component active={open} visible={visible} onExit={onExit} />
      </Suspense>
    </div>,
    document.body,
  );
}
