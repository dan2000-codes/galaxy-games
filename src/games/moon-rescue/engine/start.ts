/** Sets up the canvas, sizes it to the window, and runs the game on a fixed-timestep loop. */
import { Sound } from './audio';
import { H, STEP, W } from './constants';
import { Game } from './Game';
import { Input } from './input';

export interface GameHandle {
  setActive(active: boolean): void;
  setVisible(visible: boolean): void;
  setTouch(touch: boolean): void;
  /** The on-screen stick, -1..1. */
  stick(x: number, y: number): void;
  fire(down: boolean): void;
  togglePause(): void;
  setMuted(muted: boolean): void;
  stop(): void;
}

export function startGame(canvas: HTMLCanvasElement, frame: HTMLElement, surface: HTMLElement): GameHandle {
  const ctx = canvas.getContext('2d', { alpha: false })!;
  const input = new Input(surface);
  const sound = new Sound();
  const game = new Game(input, sound);
  let renderScale = 1;
  // ?debug exposes the game in the console (e.g. moonRescue.fuel = 100, moonRescue.lives = 9).
  if (new URLSearchParams(location.search).has('debug')) Object.assign(window, { moonRescue: game });

  function resize() {
    const scale = Math.min(window.innerWidth / W, window.innerHeight / H);
    const w = Math.floor(W * scale);
    const h = Math.floor(H * scale);
    frame.style.width = `${w}px`;
    frame.style.height = `${h}px`;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    // keep the pre-rendered art cache stable for tiny size changes
    renderScale = Math.round((canvas.width / W) * 20) / 20;
  }
  window.addEventListener('resize', resize);
  resize();

  const onHidden = () => document.hidden && game.autoPause();
  document.addEventListener('visibilitychange', onHidden);

  let active = false;
  let visible = true;
  let acc = 0;
  let last = performance.now();
  let frameId = 0;

  function loop(now: number) {
    acc += Math.min((now - last) / 1000, 0.25);
    last = now;
    if (visible) {
      // a game in progress freezes while closed; the title screen keeps playing its demo
      const running = active || game.state === 'title';
      while (acc >= STEP) {
        if (running) game.update(STEP);
        acc -= STEP;
      }
      game.draw(ctx, renderScale);
    } else acc = 0;
    frameId = requestAnimationFrame(loop);
  }
  frameId = requestAnimationFrame(loop);

  function setActive(on: boolean) {
    if (on === active) return;
    active = on;
    if (on) {
      input.attach();
      sound.enable();
    } else {
      input.detach();
      sound.disable();
      game.autoPause();
    }
  }

  return {
    setActive,
    setVisible(v) {
      visible = v;
    },
    setTouch(t) {
      game.touch = t;
    },
    stick(x, y) {
      input.stickX = x;
      input.stickY = y;
    },
    fire(down) {
      input.touchFire = down;
      if (down) input.press('Space');
    },
    togglePause: () => game.togglePause(),
    setMuted: (m) => sound.setMuted(m),
    stop() {
      setActive(false);
      cancelAnimationFrame(frameId);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onHidden);
    },
  };
}
