/**
 * On-screen flight controls for tablets and phones (shown by SpaceRangerGame in touch mode):
 * a stick on the left steers (like the mouse), buttons on the right stand in for the keys.
 */
import { useEffect, type ReactNode } from 'react';
import { TouchButton, TouchStick } from '@/shell/TouchControls';
import { useEngine } from './engineContext';

const HELD_KEYS = ['Space', 'ShiftLeft', 'KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyT'];

export function TouchControls() {
  const engine = useEngine();
  // Let go of everything when the controls disappear (docking, map, keyboard used…).
  useEffect(
    () => () => {
      engine?.touchStick(0, 0);
      HELD_KEYS.forEach((k) => engine?.touchKey(k, false));
    },
    [engine],
  );
  if (!engine) return null;

  const hold = (code: string, label: string, className: string, children: ReactNode) => (
    <TouchButton className={className} label={label} onDown={() => engine.touchKey(code, true)} onUp={() => engine.touchKey(code, false)}>
      {children}
    </TouchButton>
  );

  return (
    <div className="sr-touch">
      <TouchStick className="sr-t-stick" size={170} label="Steer" onChange={(x, y) => engine.touchStick(x, y)} />
      {hold('Space', 'Fire', 'sr-t-fire', 'Fire')}
      {hold('ShiftLeft', 'Boost', 'sr-t-boost', 'Boost')}
      {hold('KeyW', 'Throttle up', 'sr-t-thr-up', <>Thr<br />+</>)}
      {hold('KeyS', 'Throttle down', 'sr-t-thr-down', <>Thr<br />−</>)}
      {hold('KeyA', 'Roll left', 'sr-t-roll-l', '⟲')}
      {hold('KeyD', 'Roll right', 'sr-t-roll-r', '⟳')}
      {/* Next target is a single press: down presses, up releases. */}
      {hold('KeyT', 'Next target', 'sr-t-target', 'Tgt')}
    </div>
  );
}
