/** Lightweight 2D-canvas starfield behind the library: drifting, twinkling stars with parallax. */
import { useEffect, useRef } from 'react';

const STARS_PER_MEGAPIXEL = 260;

export function Starfield({ paused }: { paused: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || paused) return; // hidden behind a full-screen game: save the CPU
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let stars: { x: number; y: number; z: number; tw: number }[] = [];
    let w = 0;
    let h = 0;

    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.round(((w * h) / 1e6) * STARS_PER_MEGAPIXEL) + 60;
      stars = Array.from({ length: n }, () => ({ x: Math.random() * w, y: Math.random() * h, z: Math.random(), tw: Math.random() * 6.28 }));
    };
    resize();
    window.addEventListener('resize', resize);

    let raf = 0;
    let last = performance.now();
    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      ctx.clearRect(0, 0, w, h);
      for (const s of stars) {
        // Nearer stars (higher z) are bigger, brighter and drift faster.
        if (!still) {
          s.x -= dt * (4 + s.z * 18);
          if (s.x < -2) s.x = w + 2;
        }
        const a = (0.25 + s.z * 0.75) * (0.7 + 0.3 * Math.sin(now / 700 + s.tw));
        ctx.fillStyle = `rgba(${200 + s.z * 55}, ${215 + s.z * 40}, 255, ${a})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, 0.4 + s.z * 1.3, 0, Math.PI * 2);
        ctx.fill();
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, [paused]);

  return <canvas ref={ref} className="gg-stars" aria-hidden />;
}
