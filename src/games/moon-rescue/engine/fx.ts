/** Visual effects: sparks, glows, smoke and moon dust, debris, shockwave rings, popups, shake. */
const MAX_PARTS = 1800;

const SPARK = 0;
const GLOW = 1;
const SMOKE = 2;
const DEBRIS = 3;
const DUST = 4;

interface Part {
  k: number;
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
  rot: number;
  vr: number;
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
  big: boolean;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);

export function rgba(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

const glows = new Map<string, HTMLCanvasElement>();
/** A soft round glow (cached per colour). */
export function glowImage(color: string) {
  let g = glows.get(color);
  if (!g) {
    g = document.createElement('canvas');
    g.width = g.height = 64;
    const c = g.getContext('2d')!;
    const grad = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, rgba(color, 0.9));
    grad.addColorStop(0.3, rgba(color, 0.4));
    grad.addColorStop(0.65, rgba(color, 0.1));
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

export class Fx {
  private parts: Part[] = [];
  private rings: Ring[] = [];
  private popups: Popup[] = [];
  private trauma = 0;
  flash = 0;
  flashColor = '#ffffff';

  clear() {
    this.parts.length = 0;
    this.rings.length = 0;
    this.popups.length = 0;
    this.trauma = 0;
    this.flash = 0;
  }

  private add(k: number, x: number, y: number, vx: number, vy: number, life: number, size: number, color: string, gravity = 0, grow = 0) {
    if (this.parts.length >= MAX_PARTS) return;
    this.parts.push({ k, x, y, vx, vy, life, max: life, size, grow, color, gravity, rot: Math.random() * 6.28, vr: rand(-8, 8) });
  }

  sparks(x: number, y: number, color: string, n: number, speed: number, life = 0.4, size = 1.5, dir?: number, spread = Math.PI, gravity = 0) {
    for (let i = 0; i < n; i++) {
      const a = dir === undefined ? Math.random() * Math.PI * 2 : dir + rand(-spread, spread);
      const s = speed * rand(0.3, 1);
      this.add(SPARK, x, y, Math.cos(a) * s, Math.sin(a) * s, life * rand(0.6, 1.2), size, color, gravity);
    }
  }
  glow(x: number, y: number, color: string, size: number, life: number, grow = 0) {
    this.add(GLOW, x, y, 0, 0, life, size, color, 0, grow);
  }
  smoke(x: number, y: number, n: number, color = '#8a8aa0', speed = 30, life = 1) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      this.add(SMOKE, x + rand(-4, 4), y + rand(-4, 4), Math.cos(a) * speed * rand(0.2, 1), Math.sin(a) * speed * rand(0.2, 1) - 8, life * rand(0.6, 1.2), rand(4, 8), color, 0, 14);
    }
  }
  /** Moon dust kicked up sideways along the ground. */
  dust(x: number, y: number, n: number, strength: number) {
    for (let i = 0; i < n; i++) {
      const side = Math.random() < 0.5 ? -1 : 1;
      this.add(DUST, x + rand(-6, 6), y - 2, side * rand(30, 130) * strength, -rand(5, 40) * strength, rand(0.5, 1.1), rand(2, 5), '#b9b4c8', 40, 6);
    }
  }
  debris(x: number, y: number, n: number, colors: string[], speed = 180) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * rand(0.3, 1);
      this.add(DEBRIS, x, y, Math.cos(a) * s, Math.sin(a) * s - 40, rand(0.7, 1.6), rand(2, 4.5), colors[i % colors.length]!, 120);
    }
  }
  ring(x: number, y: number, max: number, color: string, life = 0.45, width = 3) {
    this.rings.push({ x, y, max, life, total: life, color, width });
  }
  popup(x: number, y: number, text: string, color = '#ffffff', big = false) {
    this.popups.push({ x, y, text, color, life: big ? 1.6 : 1, big });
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

  explosion(x: number, y: number, power: number, color: string) {
    this.glow(x, y, '#ffffff', 16 * power, 0.18);
    this.glow(x, y, color, 34 * power, 0.5, 40 * power);
    this.sparks(x, y, color, Math.round(20 * power), 260 * power, 0.6);
    this.sparks(x, y, '#ffe9a8', Math.round(8 * power), 340 * power, 0.35, 1.2);
    this.smoke(x, y, Math.round(6 * power), '#6a6070', 40 * power, 1.2);
    this.ring(x, y, 40 * power, color, 0.4 + 0.1 * power, 2 + power);
    this.shake(0.15 * power);
  }

  update(dt: number, ground?: (x: number) => number) {
    const ps = this.parts;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i]!;
      p.life -= dt;
      if (p.life <= 0) {
        ps[i] = ps[ps.length - 1]!;
        ps.pop();
        continue;
      }
      const d = Math.pow(p.k === SPARK ? 0.92 : p.k === DUST ? 0.95 : 0.97, dt * 60);
      p.vx *= d;
      p.vy = p.vy * d + p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.size += p.grow * dt;
      p.rot += p.vr * dt;
      // debris bounces off the moon
      if (p.k === DEBRIS && ground) {
        const g = ground(p.x);
        if (p.y > g) {
          p.y = g;
          p.vy *= -0.35;
          p.vx *= 0.6;
        }
      }
    }
    for (let i = this.rings.length - 1; i >= 0; i--) if ((this.rings[i]!.life -= dt) <= 0) this.rings.splice(i, 1);
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const p = this.popups[i]!;
      p.life -= dt;
      p.y -= (p.big ? 18 : 34) * dt;
      if (p.life <= 0) this.popups.splice(i, 1);
    }
    this.trauma = Math.max(0, this.trauma - dt * 1.5);
    this.flash = Math.max(0, this.flash - dt * 2.2);
  }

  offset() {
    const a = this.trauma * this.trauma * 12;
    return { x: rand(-a, a), y: rand(-a, a) };
  }

  /** Smoke and dust (drawn normally, under the bright stuff). */
  drawBack(ctx: CanvasRenderingContext2D) {
    for (const p of this.parts) {
      if (p.k !== SMOKE && p.k !== DUST) continue;
      const f = p.life / p.max;
      ctx.globalAlpha = (p.k === DUST ? 0.45 : 0.3) * f;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  draw(ctx: CanvasRenderingContext2D) {
    for (const p of this.parts) {
      if (p.k !== DEBRIS) continue;
      ctx.globalAlpha = Math.min(1, (p.life / p.max) * 2);
      ctx.fillStyle = p.color;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.66);
      ctx.restore();
    }
    ctx.globalCompositeOperation = 'lighter';
    for (const p of this.parts) {
      const f = p.life / p.max;
      if (p.k === GLOW) drawGlow(ctx, p.color, p.x, p.y, p.size, f * 0.7);
      else if (p.k === SPARK) {
        ctx.globalAlpha = Math.min(1, f * 1.4);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.size;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035);
        ctx.stroke();
      }
    }
    for (const r of this.rings) {
      const f = r.life / r.total;
      ctx.globalAlpha = f * 0.8;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.width * f + 0.5;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.max * (1 - f * f), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const p of this.popups) {
      ctx.font = `800 ${p.big ? 16 : 11}px 'Orbitron', sans-serif`;
      ctx.globalAlpha = Math.min(1, p.life * 2.5);
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(0,0,0,0.7)';
      ctx.strokeText(p.text, p.x, p.y);
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, p.x, p.y);
    }
    ctx.globalAlpha = 1;
  }

  drawFlash(ctx: CanvasRenderingContext2D, w: number, h: number) {
    if (this.flash <= 0) return;
    ctx.globalAlpha = Math.min(0.25, this.flash * 0.4);
    ctx.fillStyle = this.flashColor;
    ctx.fillRect(-20, -20, w + 40, h + 40);
    ctx.globalAlpha = 1;
  }
}
