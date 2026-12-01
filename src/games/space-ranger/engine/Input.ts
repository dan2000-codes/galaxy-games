/**
 * Keyboard + mouse state. Attached only while the game is open (active).
 * Mouse position is a virtual joystick: its offset from the screen centre steers the ship.
 */
const GAME_KEYS = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight', 'Tab']);

export class Input {
  readonly held = new Set<string>();
  private readonly pressed = new Set<string>();
  /** -1..1 from the centre, scaled by half the smaller screen dimension (may exceed 1 at the edges). */
  readonly mouse = { x: 0, y: 0 };
  mouseDown = false;

  constructor(
    private readonly root: HTMLElement,
    private readonly canvas: HTMLElement,
  ) {}

  attach() {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('blur', this.clear);
    this.canvas.addEventListener('pointerdown', this.onDown);
    this.canvas.addEventListener('contextmenu', this.prevent);
  }

  detach() {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('pointerup', this.onUp);
    window.removeEventListener('blur', this.clear);
    this.canvas.removeEventListener('pointerdown', this.onDown);
    this.canvas.removeEventListener('contextmenu', this.prevent);
    this.clear();
  }

  /** True once per key press. */
  consume(code: string) {
    return this.pressed.delete(code);
  }
  isDown(...codes: string[]) {
    return codes.some((c) => this.held.has(c));
  }
  endFrame() {
    this.pressed.clear();
  }

  /** Re-centre the virtual joystick (e.g. on launch), so the ship doesn't start spinning. */
  centreMouse() {
    this.mouse.x = 0;
    this.mouse.y = 0;
  }

  private clear = () => {
    this.held.clear();
    this.pressed.clear();
    this.mouseDown = false;
  };
  private prevent = (e: Event) => e.preventDefault();

  private onKeyDown = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
    // Also stops Space "clicking" whichever HUD button last had focus.
    if (GAME_KEYS.has(e.code)) e.preventDefault();
    if (!e.repeat) this.pressed.add(e.code);
    this.held.add(e.code);
  };
  private onKeyUp = (e: KeyboardEvent) => {
    this.held.delete(e.code);
  };
  private onMove = (e: PointerEvent) => {
    // The game fills the window while it's being played, so the root's box is the screen.
    const r = this.root.getBoundingClientRect();
    const half = Math.min(r.width, r.height) / 2 || 1;
    this.mouse.x = (e.clientX - (r.left + r.width / 2)) / half;
    this.mouse.y = (e.clientY - (r.top + r.height / 2)) / half;
  };
  private onDown = (e: PointerEvent) => {
    if (e.button === 0) this.mouseDown = true;
    this.onMove(e);
  };
  private onUp = (e: PointerEvent) => {
    if (e.button === 0) this.mouseDown = false;
  };
}
