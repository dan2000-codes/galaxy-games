/**
 * Keyboard + pointer input. Attached only while the game is open.
 *
 * Pointer (finger or mouse) is "drag to fly": the ship moves by however far you drag, from
 * wherever you put your finger down, so your finger never covers the ship. Holding a finger
 * down also fires.
 */
const GAME_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', 'Enter', 'KeyZ', 'KeyX', 'KeyB', 'KeyP']);

export class Input {
  private held = new Set<string>();
  private pressed = new Set<string>();
  private id = -1;
  private lx = 0;
  private ly = 0;
  private dx = 0;
  private dy = 0;
  /** A finger / mouse button is down on the playfield. */
  dragging = false;
  /** It went down since the last step. */
  tapped = false;
  /** Screen px per virtual px (set on resize). */
  scale = 1;

  constructor(private readonly surface: HTMLElement) {}

  attach() {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.clear);
    this.surface.addEventListener('pointerdown', this.onDown);
    window.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('pointercancel', this.onUp);
  }

  detach() {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.clear);
    this.surface.removeEventListener('pointerdown', this.onDown);
    window.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('pointerup', this.onUp);
    window.removeEventListener('pointercancel', this.onUp);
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
  /** On-screen buttons press keys through here. */
  press(code: string) {
    this.pressed.add(code);
  }
  /** Drag distance (virtual px) since the last call. */
  takeDrag() {
    const d = { x: this.dx, y: this.dy };
    this.dx = 0;
    this.dy = 0;
    return d;
  }
  endStep() {
    this.pressed.clear();
    this.tapped = false;
  }

  private clear = () => {
    this.held.clear();
    this.pressed.clear();
    this.id = -1;
    this.dragging = false;
    this.dx = this.dy = 0;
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
    // Buttons (library, pause, bomb…) handle their own taps.
    if ((e.target as Element | null)?.closest?.('button, .gg-tc')) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    this.tapped = true;
    if (this.id !== -1) return;
    this.id = e.pointerId;
    this.lx = e.clientX;
    this.ly = e.clientY;
    this.dragging = true;
    e.preventDefault();
  };
  private onMove = (e: PointerEvent) => {
    if (e.pointerId !== this.id) return;
    this.dx += (e.clientX - this.lx) / this.scale;
    this.dy += (e.clientY - this.ly) / this.scale;
    this.lx = e.clientX;
    this.ly = e.clientY;
  };
  private onUp = (e: PointerEvent) => {
    if (e.pointerId !== this.id) return;
    this.id = -1;
    this.dragging = false;
  };
}
