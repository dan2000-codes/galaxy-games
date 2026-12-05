/**
 * The dot-matrix display in the backbox. Text is drawn into a tiny 120×26 canvas, blown up with
 * hard edges, then covered with a mask of round holes (the dots) and given a soft glow.
 */
const DW = 120;
const DH = 26;
const FONT = "'Orbitron', sans-serif";

export type DmdStyle = 'zoom' | 'flash' | 'scroll';

export interface DmdMessage {
  title: string;
  sub?: string;
  color?: string;
  /** Seconds on screen. */
  dur?: number;
  style?: DmdStyle;
  /** Twinkling dots around the text (jackpots). */
  sparkle?: boolean;
  /** Replace whatever is showing now. */
  urgent?: boolean;
}

type Msg = Required<DmdMessage>;

export class Dmd {
  private src: HTMLCanvasElement;
  private g: CanvasRenderingContext2D;
  private queue: Msg[] = [];
  private cur: { m: Msg; t: number } | null = null;
  private mask: HTMLCanvasElement | null = null;
  private maskKey = '';

  constructor() {
    this.src = document.createElement('canvas');
    this.src.width = DW;
    this.src.height = DH;
    this.g = this.src.getContext('2d')!;
  }

  get busy() {
    return !!this.cur;
  }

  show(m: DmdMessage) {
    const full: Msg = { sub: '', color: '#ff8a1e', dur: 2, style: 'zoom', sparkle: false, urgent: false, ...m };
    if (full.urgent) {
      this.queue.length = 0;
      this.cur = { m: full, t: 0 };
    } else if (!this.cur) this.cur = { m: full, t: 0 };
    else if (this.queue.length < 3) this.queue.push(full);
  }

  clear() {
    this.cur = null;
    this.queue.length = 0;
  }

  update(dt: number) {
    if (!this.cur) return;
    this.cur.t += dt;
    if (this.cur.t >= this.cur.m.dur) {
      const next = this.queue.shift();
      this.cur = next ? { m: next, t: 0 } : null;
    }
  }

  private fit(text: string, size: number, weight: number, max = DW - 4) {
    const g = this.g;
    let s = size;
    for (; s > 5; s--) {
      g.font = `${weight} ${s}px ${FONT}`;
      if (g.measureText(text).width <= max) break;
    }
    return s;
  }

  /**
   * Draws the display at (x, y, w, h). `idle` is shown when no message is up:
   * a big line and a small line.
   */
  draw(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, rs: number, idle: { big: string; small: string; color?: string }, time: number) {
    const g = this.g;
    g.fillStyle = '#140a04';
    g.fillRect(0, 0, DW, DH);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    let color = idle.color ?? '#ff8a1e';
    if (this.cur) {
      const { m, t } = this.cur;
      color = m.color;
      g.fillStyle = color;
      const hasSub = !!m.sub;
      const ty = hasSub ? 9 : 13;
      const size = this.fit(m.title, hasSub ? 13 : 16, 900);
      g.font = `900 ${size}px ${FONT}`;
      const show = !(m.style === 'flash' && t < 0.9 && Math.floor(t * 10) % 2);
      if (show) {
        g.save();
        if (m.style === 'zoom') {
          const k = 1 + 2.5 * Math.max(0, 1 - t / 0.22);
          g.translate(DW / 2, ty);
          g.scale(k, k);
          g.fillText(m.title, 0, 0);
        } else if (m.style === 'scroll') {
          const tw = g.measureText(m.title).width;
          const xx = Math.max(DW / 2, DW + tw / 2 - t * 160);
          g.fillText(m.title, xx, ty);
        } else g.fillText(m.title, DW / 2, ty);
        g.restore();
      }
      if (hasSub && t > 0.15) {
        g.font = `700 ${this.fit(m.sub, 8, 700)}px ${FONT}`;
        g.fillText(m.sub, DW / 2, 21);
      }
      if (m.sparkle)
        for (let i = 0; i < 14; i++) {
          g.fillStyle = Math.random() < 0.5 ? '#ffffff' : color;
          g.fillRect(Math.floor(Math.random() * DW), Math.random() < 0.5 ? Math.floor(Math.random() * 3) : DH - 1 - Math.floor(Math.random() * 3), 1, 1);
        }
      // a frame that pulses for big messages
      if (m.sparkle || m.style === 'flash') {
        g.strokeStyle = Math.floor(time * 8) % 2 ? color : '#140a04';
        g.lineWidth = 1;
        g.strokeRect(0.5, 0.5, DW - 1, DH - 1);
      }
    } else {
      g.fillStyle = color;
      g.font = `900 ${this.fit(idle.big, 14, 900)}px ${FONT}`;
      g.fillText(idle.big, DW / 2, 9);
      g.font = `700 ${this.fit(idle.small, 8, 700)}px ${FONT}`;
      g.fillText(idle.small, DW / 2, 21);
    }

    // blow it up, dot it, glow it
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.src, x, y, w, h);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.dotMask(w, h, rs), x, y, w, h);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.22;
    ctx.drawImage(this.src, x - 3, y - 3, w + 6, h + 6);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  private dotMask(w: number, h: number, rs: number) {
    const key = `${w}x${h}@${rs}`;
    if (this.mask && this.maskKey === key) return this.mask;
    const m = document.createElement('canvas');
    m.width = Math.ceil(w * rs);
    m.height = Math.ceil(h * rs);
    const c = m.getContext('2d')!;
    c.fillStyle = '#05030a';
    c.fillRect(0, 0, m.width, m.height);
    c.globalCompositeOperation = 'destination-out';
    const dx = m.width / DW;
    const dy = m.height / DH;
    const r = Math.min(dx, dy) * 0.4;
    for (let j = 0; j < DH; j++)
      for (let i = 0; i < DW; i++) {
        c.beginPath();
        c.arc((i + 0.5) * dx, (j + 0.5) * dy, r, 0, Math.PI * 2);
        c.fill();
      }
    this.mask = m;
    this.maskKey = key;
    return m;
  }
}
