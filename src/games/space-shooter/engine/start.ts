/** Sets up the canvas, sizes it to the window, and runs the game on a fixed-timestep loop. */
import { Sound } from './audio';
import { H, STEP, W } from './constants';
import { Game } from './Game';
import { Input } from './input';

export interface GameHandle {
  /** The game fills the screen (input and sound on) or is closed (frozen). */
  setActive(active: boolean): void;
  /** false once it is hidden behind its card: skip updating and drawing. */
  setVisible(visible: boolean): void;
  /** Show touch prompts instead of keyboard ones. */
  setTouch(touch: boolean): void;
  bomb(): void;
  togglePause(): void;
  setMuted(muted: boolean): void;
  stop(): void;
}

/**
 * @param canvas the game canvas
 * @param frame its wrapper, sized here to the largest 2:3 box that fits the window
 * @param surface the element that takes drag-to-fly input (the whole game area)
 */
export function startGame(canvas: HTMLCanvasElement, frame: HTMLElement, surface: HTMLElement): GameHandle {
  const ctx = canvas.getContext('2d', { alpha: false })!;
  const input = new Input(surface);
  const sound = new Sound();
  const game = new Game(input, sound);
  let renderScale = 1;
  // ?debug exposes the game for testing in the console (e.g. jump ahead: spaceShooter.scroll = 6000).
  if (new URLSearchParams(location.search).has('debug')) Object.assign(window, { spaceShooter: game });

  /**
   * The Galaxy Games shell gives a game a full-window box (it shrinks it with a CSS transform
   * while it's a card), so the window size is the right size here.
   */
  function resize() {
    const scale = Math.min(window.innerWidth / W, window.innerHeight / H);
    const w = Math.floor(W * scale);
    const h = Math.floor(H * scale);
    frame.style.width = `${w}px`;
    frame.style.height = `${h}px`;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    renderScale = canvas.width / W;
    input.scale = scale;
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
      // A game in progress freezes while closed; the title screen keeps animating.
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
      sound.enable(); // opening the game was a click, so audio is allowed now
    } else {
      input.detach();
      sound.disable();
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
    bomb: () => game.pressBomb(),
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
