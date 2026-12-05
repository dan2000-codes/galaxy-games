/**
 * Keyboard + touch / mouse input. Attached only while the game is open.
 * Touch: hold the left or right half of the screen for that flipper (several fingers at once are
 * fine). The right side also pulls the plunger while a ball waits in the shooter lane.
 */
const GAME_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', 'Enter', 'ShiftLeft', 'ShiftRight', 'Slash', 'KeyZ', 'KeyN', 'KeyP']);

export class Input {
  private held = new Set<string>();
  private pressed = new Set<string>();
  /** Active pointers and which side of the screen they're on. */
  private pointers = new Map<number, -1 | 1>();
  /** Something was tapped / clicked since the last step. */
  tapped = false;

  constructor(private readonly surface: HTMLElement) {}

  attach() {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.clear);
    this.surface.addEventListener('pointerdown', this.onDown);
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('pointercancel', this.onUp);
  }

  detach() {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.clear);
    this.surface.removeEventListener('pointerdown', this.onDown);
    window.removeEventListener('pointerup', this.onUp);
    window.removeEventListener('pointercancel', this.onUp);
    this.clear();
  }

  isDown(...codes: string[]) {
    return codes.some((c) => this.held.has(c));
  }
  consume(...codes: string[]) {
    let hit = false;
    for (const c of codes) if (this.pressed.delete(c)) hit = true;
    return hit;
  }
  /** A pointer is held on that side of the screen. */
  side(s: -1 | 1) {
    for (const v of this.pointers.values()) if (v === s) return true;
    return false;
  }
  endStep() {
    this.pressed.clear();
    this.tapped = false;
  }

  private clear = () => {
    this.held.clear();
    this.pressed.clear();
    this.pointers.clear();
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
    const r = this.surface.getBoundingClientRect();
    this.pointers.set(e.pointerId, e.clientX < r.left + r.width / 2 ? -1 : 1);
    this.tapped = true;
    e.preventDefault();
  };
  private onUp = (e: PointerEvent) => {
    this.pointers.delete(e.pointerId);
  };
}
