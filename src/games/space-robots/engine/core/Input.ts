// Keyboard state. "held" = key is down now. "pressed" = went down since the last update step.

const held = new Set<string>();
const pressed = new Set<string>();
const GAME_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', 'Enter']);

function onKeyDown(e: KeyboardEvent) {
  if (GAME_KEYS.has(e.code)) e.preventDefault(); // stop the page scrolling
  if (!e.repeat) pressed.add(e.code);
  held.add(e.code);
}
function onKeyUp(e: KeyboardEvent) {
  held.delete(e.code);
}
function onBlur() {
  held.clear();
}

/**
 * On-screen touch controls press and release keys through here, so the game can't tell them apart
 * from the keyboard. Holding is idempotent: only the first `down` counts as a press.
 */
export function setVirtualKey(code: string, down: boolean) {
  if (down) {
    if (!held.has(code)) pressed.add(code);
    held.add(code);
  } else held.delete(code);
}

/** Start listening to the keyboard. Returns a function that stops listening. */
export function attachInput(): () => void {
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  return () => {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
    held.clear();
    pressed.clear();
  };
}

const any = (set: Set<string>, ...codes: string[]) => codes.some((c) => set.has(c));

export const Input = {
  get left() { return any(held, 'ArrowLeft', 'KeyA'); },
  get right() { return any(held, 'ArrowRight', 'KeyD'); },
  get up() { return any(held, 'ArrowUp', 'KeyW'); },
  get down() { return any(held, 'ArrowDown', 'KeyS'); },
  get fire() { return any(pressed, 'Space', 'KeyZ'); },
  get start() { return any(pressed, 'Enter', 'Space'); },
  /** Call once at the end of every update step. */
  endStep() { pressed.clear(); },
};
