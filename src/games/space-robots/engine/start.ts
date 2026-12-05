import * as THREE from 'three';
import { Game } from './Game';
import { attachInput } from './core/Input';
import { unlockAudio } from './core/Sound';
import { VIEW_H, VIEW_W } from './Tuning';

/** Room (px) the touch controls need in each bottom corner (see .sr-touch in space-robots.css). */
const TOUCH_SPACE = 190;

export interface StartOptions {
  /** Skip the title screen. */
  autoStart?: boolean;
  /** Mission number to start at, 1-based (for testing). */
  startMission?: number;
}

export interface GameHandle {
  /**
   * Active = the player is playing (keyboard attached). Inactive = a library preview:
   * the title screen keeps animating, but a game in progress freezes until the player comes back.
   */
  setActive(active: boolean): void;
  /** false while another game covers this one: skip updating and drawing. */
  setVisible(visible: boolean): void;
  /** On-screen touch controls shown: shrink the screen so they don't cover it. */
  setTouchControls(on: boolean): void;
  /** Stops everything and frees resources. */
  stop(): void;
}

/** Sets up three.js on the canvas and runs the game loop. */
export function startGame(canvas: HTMLCanvasElement, frame: HTMLElement, options: StartOptions = {}): GameHandle {
  // Renderer, scene, camera: the three.js trio.
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
  renderer.setPixelRatio(window.devicePixelRatio);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000000);
  // Orthographic camera: one unit = one virtual pixel, origin at bottom-left, y up.
  const camera = new THREE.OrthographicCamera(0, VIEW_W, VIEW_H, 0, -100, 100);

  const game = new Game(scene, {
    autoStart: options.autoStart,
    startIndex: (options.startMission ?? 1) - 1,
  });

  /**
   * Scale the 224x288 virtual screen to fit the window, keeping its shape (letterboxing).
   * The Galaxy Games shell always gives a game a full-window box (it shrinks the preview with a
   * CSS transform), so the window size is the right size here too.
   */
  let touchControls = false;
  function resize() {
    const W = window.innerWidth;
    const H = window.innerHeight;
    let scale = Math.min(W / VIEW_W, H / VIEW_H);
    let below = 0;
    if (touchControls) {
      // Leave room for the controls in the bottom corners: either beside the screen (landscape)
      // or in a strip below it (portrait), whichever leaves the bigger screen.
      const beside = Math.min((W - 2 * TOUCH_SPACE) / VIEW_W, H / VIEW_H);
      const under = Math.min(W / VIEW_W, (H - TOUCH_SPACE) / VIEW_H);
      scale = Math.max(beside, under);
      if (under > beside) below = TOUCH_SPACE;
    }
    (frame.parentElement as HTMLElement).style.paddingBottom = `${below}px`;
    const w = Math.floor(VIEW_W * scale);
    const h = Math.floor(VIEW_H * scale);
    frame.style.width = `${w}px`;
    frame.style.height = `${h}px`;
    frame.style.setProperty('--px', `${scale}px`);
    renderer.setSize(w, h, false);
    game.onResize(scale);
  }
  window.addEventListener('resize', resize);
  resize();

  let active = false;
  let visible = true;
  let detachInput: (() => void) | null = null;

  // Fixed-timestep game loop: update in exact 1/60 s steps, render once per frame.
  const STEP = 1 / 60;
  let accumulator = 0;
  let last = performance.now();
  let frameId = 0;

  function loop(now: number) {
    accumulator += Math.min((now - last) / 1000, 0.25); // cap to avoid a huge catch-up after a tab switch
    last = now;
    if (!visible) {
      frameId = requestAnimationFrame(loop);
      return;
    }
    const running = active || game.screen === 'title';
    while (accumulator >= STEP) {
      if (running) game.update(STEP);
      accumulator -= STEP;
    }

    renderer.render(scene, camera);
    // Some missions add a 3D scene with its own perspective camera. Draw it on top
    // of the 2D scene without clearing the picture, only the depth buffer.
    const overlay = game.overlay;
    if (overlay) {
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.render(overlay.scene, overlay.camera);
      renderer.autoClear = true;
    }

    frameId = requestAnimationFrame(loop);
  }
  frameId = requestAnimationFrame(loop);

  function setActive(on: boolean) {
    if (on === active) return;
    active = on;
    if (on) {
      detachInput = attachInput();
      unlockAudio(); // opening the game was a click, so audio is allowed now
      window.addEventListener('keydown', unlockAudio);
    } else {
      detachInput?.();
      detachInput = null;
      window.removeEventListener('keydown', unlockAudio);
    }
  }

  return {
    setActive,
    setVisible(v: boolean) {
      visible = v;
    },
    setTouchControls(on: boolean) {
      touchControls = on;
      resize();
    },
    stop() {
      setActive(false);
      cancelAnimationFrame(frameId);
      window.removeEventListener('resize', resize);
      game.dispose();
      renderer.dispose();
    },
  };
}
