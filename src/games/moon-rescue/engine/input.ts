/**
 * Keyboard input plus the on-screen controls (stick + fire button), all as one set of "intents".
 * Attached only while the game is open.
 */
const GAME_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', 'Enter', 'KeyZ', 'KeyX', 'KeyP', 'KeyA', 'KeyD', 'KeyW', 'KeyS']);

export class Input {
  private held = new Set<string>();
  private pressed = new Set<string>();
  /** Touch stick, -1..1 (right / down positive). */
  stickX = 0;
  stickY = 0;
  touchFire = false;
  /** The screen (not a button) was tapped since the last step. */
  tapped = false;

  constructor(private readonly surface: HTMLElement) {}

  attach() {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.clear);
    this.surface.addEventListener('pointerdown', this.onDown);
  }

  detach() {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.clear);
    this.surface.removeEventListener('pointerdown', this.onDown);
    this.clear();
  }

  isDown(...codes: string[]) {
    return codes.some((c) => this.held.has(c));
  }
  /** True once per key press. */
  consume(...codes: string[]) {
    let hit = false;
    for (const c of codes) if (this.pressed.delete(c)) hit = true;
    return hit;
  }
  press(code: string) {
    this.pressed.add(code);
  }

  /** Steering, -1..1. */
  get steer() {
    const k = (this.isDown('ArrowRight', 'KeyD') ? 1 : 0) - (this.isDown('ArrowLeft', 'KeyA') ? 1 : 0);
    if (k) return k;
    return Math.abs(this.stickX) > 0.15 ? Math.max(-1, Math.min(1, this.stickX * 1.3)) : 0;
  }
  /** Main engine, 0..1 (push the stick up to thrust). */
  get thrust() {
    if (this.isDown('ArrowUp', 'KeyW')) return 1;
    return this.stickY < -0.25 ? Math.min(1, (-this.stickY - 0.25) / 0.55) : 0;
  }
  get fire() {
    return this.touchFire || this.isDown('Space', 'KeyZ', 'KeyX');
  }
  /** Drop out of the mothership. */
  get launch() {
    return this.isDown('ArrowDown', 'KeyS') || this.stickY > 0.4;
  }

  endStep() {
    this.pressed.clear();
    this.tapped = false;
  }

  private clear = () => {
    this.held.clear();
    this.pressed.clear();
    this.stickX = this.stickY = 0;
    this.touchFire = false;
  };

  private onKeyDown = (e: KeyboardEvent) => {
    if (GAME_KEYS.has(e.code)) e.preventDefault();
    if (!e.repeat) this.pressed.add(e.code);
    this.held.add(e.code);
  };
  private onKeyUp = (e: KeyboardEvent) => {
    this.held.delete(e.code);
  };
  private onDown = (e: PointerEvent) => {
    if ((e.target as Element | null)?.closest?.('button, .gg-tc')) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    this.tapped = true;
  };
}
