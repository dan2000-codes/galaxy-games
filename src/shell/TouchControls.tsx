/**
 * Building blocks for on-screen touch controls, shared by the games (styles in shell.css, gg-tc-*).
 * Each control captures its own pointer, so several can be held at once (steer with one thumb,
 * fire with the other) and a finger sliding off a button still releases it.
 */
import { useRef, type CSSProperties, type PointerEvent, type ReactNode } from 'react';

interface StickProps {
  /** Called with x, y in -1..1 (right / down positive) while dragged, and 0, 0 on release. */
  onChange: (x: number, y: number) => void;
  /** Diameter in px. */
  size?: number;
  className?: string;
  label?: string;
}

/** A virtual joystick: press anywhere on it and drag. */
export function TouchStick({ onChange, size = 150, className = '', label = 'Joystick' }: StickProps) {
  const base = useRef<HTMLDivElement>(null);
  const thumb = useRef<HTMLDivElement>(null);
  const id = useRef<number | null>(null);

  const move = (e: PointerEvent) => {
    const b = base.current!.getBoundingClientRect();
    const r = b.width / 2;
    let x = (e.clientX - (b.left + r)) / r;
    let y = (e.clientY - (b.top + r)) / r;
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    thumb.current!.style.transform = `translate(${x * r * 0.6}px, ${y * r * 0.6}px)`;
    onChange(x, y);
  };
  const release = () => {
    id.current = null;
    thumb.current!.style.transform = '';
    base.current!.classList.remove('held');
    onChange(0, 0);
  };

  return (
    <div
      ref={base}
      className={`gg-tc gg-tc-stick ${className}`}
      style={{ width: size, height: size } as CSSProperties}
      role="application"
      aria-label={label}
      onPointerDown={(e) => {
        if (id.current !== null) return;
        id.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        base.current!.classList.add('held');
        move(e);
      }}
      onPointerMove={(e) => e.pointerId === id.current && move(e)}
      onPointerUp={(e) => e.pointerId === id.current && release()}
      onPointerCancel={(e) => e.pointerId === id.current && release()}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div ref={thumb} className="gg-tc-thumb" />
    </div>
  );
}

interface ButtonProps {
  /** Called when the finger goes down. */
  onDown: () => void;
  /** Called when it lifts (or slides off the screen / is cancelled). */
  onUp?: () => void;
  children: ReactNode;
  className?: string;
  label?: string;
  style?: CSSProperties;
}

/** A press-and-hold button (fires on touch-down, unlike a click, so it feels instant). */
export function TouchButton({ onDown, onUp, children, className = '', label, style }: ButtonProps) {
  const id = useRef<number | null>(null);
  const release = (el: HTMLElement) => {
    if (id.current === null) return;
    id.current = null;
    el.classList.remove('held');
    onUp?.();
  };
  return (
    <div
      className={`gg-tc gg-tc-button ${className}`}
      style={style}
      role="button"
      aria-label={label}
      onPointerDown={(e) => {
        if (id.current !== null) return;
        id.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        e.currentTarget.classList.add('held');
        onDown();
      }}
      onPointerUp={(e) => e.pointerId === id.current && release(e.currentTarget)}
      onPointerCancel={(e) => e.pointerId === id.current && release(e.currentTarget)}
      onLostPointerCapture={(e) => e.pointerId === id.current && release(e.currentTarget)}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </div>
  );
}
