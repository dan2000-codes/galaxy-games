/**
 * Sparks that fly from cleared gems to the score bar along a curved path.
 * Pure DOM + Web Animations API (no React state per spark), so dozens at once stay cheap.
 * When a spark lands, the progress bar pulses.
 */
import { useEffect, useRef } from 'react';
import { fx } from '@/games/gem-cascade/fx/fxBus';

export function ScoreSparks() {
  const layer = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let batchStart = 0;
    let inBatch = 0;
    return fx.subscribe((e) => {
      if (e.type !== 'spark' || !layer.current) return;
      const bar = document.querySelector<HTMLElement>('.progress');
      if (!bar) return;

      // Stagger sparks from the same clear so they stream in one after another.
      const now = performance.now();
      if (now - batchStart > 120) {
        batchStart = now;
        inBatch = 0;
      }
      const delay = inBatch++ * 35;

      const target = bar.getBoundingClientRect();
      const tx = target.left + target.width * Math.min(0.98, Number(bar.dataset.progress ?? 0) + 0.02);
      const ty = target.top + target.height / 2;
      const midX = (e.sx + tx) / 2 + (Math.random() - 0.5) * 160;
      const midY = Math.min(e.sy, ty) - 40 - Math.random() * 60;

      const dot = document.createElement('div');
      dot.className = 'score-spark';
      dot.style.setProperty('--spark', e.color);
      layer.current.appendChild(dot);

      const at = (x: number, y: number, s: number) => `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${s})`;
      const anim = dot.animate(
        [
          { transform: at(e.sx, e.sy, 0.4), opacity: 0 },
          { transform: at(e.sx, e.sy - 10, 1.2), opacity: 1, offset: 0.12 },
          { transform: at(midX, midY, 1), opacity: 1, offset: 0.55 },
          { transform: at(tx, ty, 0.5), opacity: 0.9 },
        ],
        { duration: 650 + Math.random() * 200, delay, easing: 'cubic-bezier(0.5, 0, 0.75, 0.3)', fill: 'both' },
      );
      anim.onfinish = () => {
        dot.remove();
        bar.classList.remove('hit');
        void bar.offsetWidth; // restart the CSS pulse animation
        bar.classList.add('hit');
      };
    });
  }, []);

  return <div ref={layer} className="spark-layer" aria-hidden />;
}
