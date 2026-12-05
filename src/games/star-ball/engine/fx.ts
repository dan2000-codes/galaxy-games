/** Visual effects: sparks, glows, shockwave rings, fireworks, score popups, table shake, flashes. */
const MAX_PARTS = 1600;

interface Part {
  spark: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  grow: number;
  color: string;
  gravity: number;
}
interface Ring {
  x: number;
  y: number;
  max: number;
  life: number;
  total: number;
  color: string;
  width: number;
}
interface Popup {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);

export function rgba(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

const glows = new Map<string, HTMLCanvasElement>();
/** A soft round glow (cached per colour); draw with 'lighter'. */
export function glowImage(color: string) {
  let g = glows.get(color);
  if (!g) {
    g = document.createElement('canvas');
    g.width = g.height = 64;
    const c = g.getContext('2d')!;
    const grad = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, rgba(color, 1));
    grad.addColorStop(0.25, rgba(color, 0.55));
    grad.addColorStop(0.6, rgba(color, 0.14));
    grad.addColorStop(1, rgba(color, 0));
    c.fillStyle = grad;
    c.fillRect(0, 0, 64, 64);
    glows.set(color, g);
  }
  return g;
}
export function drawGlow(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, r: number, alpha = 1) {
  if (alpha <= 0 || r <= 0) return;
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.drawImage(glowImage(color), x - r, y - r, r * 2, r * 2);
  ctx.globalAlpha = 1;
}

export const PALETTE = ['#5ff3f0', '#ff4fd8', '#ffdd33', '#9d8cff', '#7cff6b', '#ff9a3d'];

/** Table point (x, y, height) → screen point and scale. Effects live on the table, drawn through the camera. */
export type Project = (x: number, y: number, h: number) => [number, number, number];
const flat: Project = (x, y) => [x, y, 1];
/** Height above the table that effects float at. */
const FX_H = 16;

export class Fx {
  private parts: Part[] = [];
  private rings: Ring[] = [];
  private popups: Popup[] = [];
  private pending: { t: number; fn: () => void }[] = [];
  flash = 0;
  flashColor = '#ffffff';
  private trauma = 0;

  private add(p: Part) {
    if (this.parts.length < MAX_PARTS) this.parts.push(p);
  }

  sparks(x: number, y: number, color: string, n: number, speed: number, life = 0.45, size = 1.8, gravity = 300) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * rand(0.3, 1);
      this.add({ spark: true, x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: life * rand(0.6, 1.2), max: life, size, grow: 0, color, gravity });
    }
  }

  glow(x: number, y: number, color: string, size: number, life: number, grow = 0) {
    this.add({ spark: false, x, y, vx: 0, vy: 0, life, max: life, size, grow, color, gravity: 0 });
  }

  ring(x: number, y: number, max: number, color: string, life = 0.4, width = 3) {
    this.rings.push({ x, y, max, life, total: life, color, width });
  }

  popup(x: number, y: number, text: string, color = '#ffffff') {
    this.popups.push({ x, y, text, color, life: 1 });
  }

  shake(amount: number) {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  flashScreen(alpha: number, color = '#ffffff') {
    if (alpha > this.flash) {
      this.flash = alpha;
      this.flashColor = color;
    }
  }

  burst(x: number, y: number, color: string, power = 1) {
    this.glow(x, y, '#ffffff', 14 * power, 0.15);
    this.glow(x, y, color, 30 * power, 0.4, 30 * power);
    this.sparks(x, y, color, 14 * power, 260 * power, 0.5);
    this.sparks(x, y, '#ffffff', 5 * power, 320 * power, 0.3, 1.4);
    this.ring(x, y, 34 * power, color, 0.35 + 0.1 * power, 2 + power);
  }

  /** A firework shell bursting after `delay` seconds. */
  firework(x: number, y: number, delay = 0) {
    this.pending.push({
      t: delay,
      fn: () => {
        const c = PALETTE[Math.floor(Math.random() * PALETTE.length)]!;
        this.glow(x, y, c, 60, 0.5, 40);
        this.sparks(x, y, c, 46, 420, 1.1, 2, 260);
        this.sparks(x, y, '#ffffff', 14, 300, 0.6, 1.4, 200);
        this.ring(x, y, 110, c, 0.6, 3);
      },
    });
  }

  later(delay: number, fn: () => void) {
    this.pending.push({ t: delay, fn });
  }

  update(dt: number) {
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const p = this.pending[i]!;
      if ((p.t -= dt) <= 0) {
        this.pending.splice(i, 1);
        p.fn();
      }
    }
    const ps = this.parts;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i]!;
      p.life -= dt;
      if (p.life <= 0) {
        ps[i] = ps[ps.length - 1]!;
        ps.pop();
        continue;
      }
      const d = Math.pow(0.93, dt * 60);
      p.vx *= d;
      p.vy = p.vy * d + p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.size += p.grow * dt;
    }
    for (let i = this.rings.length - 1; i >= 0; i--) if ((this.rings[i]!.life -= dt) <= 0) this.rings.splice(i, 1);
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const p = this.popups[i]!;
      p.life -= dt;
      p.y -= 40 * dt;
      if (p.life <= 0) this.popups.splice(i, 1);
    }
    this.flash = Math.max(0, this.flash - dt * 2.5);
    this.trauma = Math.max(0, this.trauma - dt * 1.6);
  }

  offset() {
    const a = this.trauma * this.trauma * 14;
    return { x: rand(-a, a), y: rand(-a, a) };
  }

  draw(ctx: CanvasRenderingContext2D, proj: Project = flat) {
    ctx.globalCompositeOperation = 'lighter';
    for (const p of this.parts) {
      const f = p.life / p.max;
      const [sx, sy, k] = proj(p.x, p.y, FX_H);
      if (!p.spark) drawGlow(ctx, p.color, sx, sy, p.size * k, f * 0.6);
      else {
        const [ex, ey] = proj(p.x - p.vx * 0.03, p.y - p.vy * 0.03, FX_H);
        ctx.globalAlpha = Math.min(1, f * 1.5);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(0.6, p.size * k);
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(ex, ey);
        ctx.stroke();
      }
    }
    for (const r of this.rings) {
      const f = r.life / r.total;
      const [sx, sy, k] = proj(r.x, r.y, 4);
      const rad = r.max * (1 - f * f) * k;
      ctx.globalAlpha = f;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.width * f + 0.5;
      ctx.beginPath();
      // rings lie on the table, so the camera's tilt squashes them
      ctx.ellipse(sx, sy, rad, rad * (proj === flat ? 1 : 0.62), 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = "800 12px 'Orbitron', sans-serif";
    for (const p of this.popups) {
      const [sx, sy] = proj(p.x, p.y, 40);
      ctx.globalAlpha = Math.min(1, p.life * 2.5);
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(0,0,0,0.75)';
      ctx.strokeText(p.text, sx, sy);
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, sx, sy);
    }
    ctx.globalAlpha = 1;
  }

  drawFlash(ctx: CanvasRenderingContext2D, w: number, h: number) {
    if (this.flash <= 0) return;
    // full-screen flashes stay gentle: a tint, never a white-out
    ctx.globalAlpha = Math.min(0.25, this.flash * 0.4);
    ctx.fillStyle = this.flashColor;
    ctx.fillRect(-20, -20, w + 40, h + 40);
    ctx.globalAlpha = 1;
  }
}
