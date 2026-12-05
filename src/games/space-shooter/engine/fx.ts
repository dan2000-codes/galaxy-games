/**
 * Visual effects: particles (sparks, glows, smoke, debris), shockwave rings, score popups, screen
 * shake and full-screen flashes. Particles from things on the base scroll with it.
 */
import { drawGlow } from './sprites';

const SPARK = 0;
const GLOW = 1;
const SMOKE = 2;
const DEBRIS = 3;
const MAX_PARTS = 2200;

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
  drag: number;
  rot: number;
  vr: number;
  ground: boolean;
}
interface Ring {
  x: number;
  y: number;
  r: number;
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

export class Fx {
  private parts: Part[] = [];
  private rings: Ring[] = [];
  private popups: Popup[] = [];
  flash = 0;
  flashColor = '#ffffff';
  private trauma = 0;

  clear() {
    this.parts.length = 0;
    this.rings.length = 0;
    this.popups.length = 0;
    this.flash = 0;
    this.trauma = 0;
  }

  private add(p: Part) {
    if (this.parts.length < MAX_PARTS) this.parts.push(p);
  }

  private part(k: number, x: number, y: number, vx: number, vy: number, life: number, size: number, color: string, ground: boolean, grow = 0, drag = 0.9) {
    this.add({ k, x, y, vx, vy, life, max: life, size, grow, color, drag, rot: Math.random() * 6.28, vr: rand(-10, 10), ground });
  }

  sparks(x: number, y: number, color: string, n: number, speed: number, life = 0.35, size = 1.6, ground = false, dir?: number, spread = Math.PI) {
    for (let i = 0; i < n; i++) {
      const a = dir === undefined ? Math.random() * Math.PI * 2 : dir + rand(-spread, spread);
      const s = speed * rand(0.35, 1);
      this.part(SPARK, x, y, Math.cos(a) * s, Math.sin(a) * s, life * rand(0.6, 1.2), size, color, ground, 0, 0.92);
    }
  }

  glow(x: number, y: number, color: string, size: number, life: number, ground = false, vx = 0, vy = 0, grow = 0) {
    this.part(GLOW, x, y, vx, vy, life, size, color, ground, grow, 0.96);
  }

  smoke(x: number, y: number, n: number, size: number, ground = false) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = rand(10, 50);
      this.part(SMOKE, x + rand(-size, size) * 0.5, y + rand(-size, size) * 0.5, Math.cos(a) * s, Math.sin(a) * s - 10, rand(0.6, 1.3), size * rand(0.5, 1), '', ground, size * 1.2, 0.95);
    }
  }

  debris(x: number, y: number, n: number, speed: number, ground = false) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * rand(0.3, 1);
      this.part(DEBRIS, x, y, Math.cos(a) * s, Math.sin(a) * s, rand(0.5, 1.1), rand(1.5, 3.5), '', ground, 0, 0.94);
    }
  }

  ring(x: number, y: number, max: number, color: string, life = 0.4, width = 3) {
    this.rings.push({ x, y, r: 0, max, life, total: life, color, width });
  }

  popup(x: number, y: number, text: string, color = '#ffffff', big = false) {
    this.popups.push({ x, y, text, color, life: big ? 1.6 : 0.9, big });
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

  /** power: 1 = small (a dart), 2 = medium, 3 = large (gunship, your ship), 4 = huge (boss). */
  explode(x: number, y: number, power: number, color: string, ground = false) {
    this.glow(x, y, '#ffffff', 16 * power, 0.16, ground);
    this.glow(x, y, color, 30 * power, 0.45, ground, 0, 0, 40 * power);
    this.glow(x, y, '#ffcc55', 20 * power, 0.35, ground, 0, 0, 20 * power);
    this.sparks(x, y, color, 8 + 8 * power, 140 + 60 * power, 0.45, 1.8, ground);
    this.sparks(x, y, '#ffffff', 4 * power, 220 + 40 * power, 0.3, 1.4, ground);
    this.smoke(x, y, 2 + 2 * power, 6 + 4 * power, ground);
    if (power >= 2) this.debris(x, y, 4 * power, 120 + 40 * power, ground);
    this.ring(x, y, 18 + 22 * power, color, 0.3 + 0.1 * power, 1.5 + power);
    if (power >= 3) this.ring(x, y, 40 * power, '#ffffff', 0.5 + 0.1 * power, 2);
    this.shake(0.05 * power * power);
    if (power >= 3) this.flashScreen(0.12 * power, color);
  }

  update(dt: number, scrollDy: number) {
    const ps = this.parts;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i]!;
      p.life -= dt;
      if (p.life <= 0) {
        ps[i] = ps[ps.length - 1]!;
        ps.pop();
        continue;
      }
      const d = Math.pow(p.drag, dt * 60);
      p.vx *= d;
      p.vy *= d;
      p.x += p.vx * dt;
      p.y += p.vy * dt + (p.ground ? scrollDy : 0);
      p.size += p.grow * dt;
      p.rot += p.vr * dt;
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i]!;
      r.life -= dt;
      r.r = r.max * (1 - Math.pow(r.life / r.total, 2));
      if (r.life <= 0) this.rings.splice(i, 1);
    }
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const p = this.popups[i]!;
      p.life -= dt;
      p.y -= 30 * dt;
      if (p.life <= 0) this.popups.splice(i, 1);
    }
    this.flash = Math.max(0, this.flash - dt * 2.2);
    this.trauma = Math.max(0, this.trauma - dt * 1.4);
  }

  /** Camera shake offset for this frame. */
  offset() {
    const a = this.trauma * this.trauma * 16;
    return { x: rand(-a, a), y: rand(-a, a) };
  }

  /** Smoke and debris: drawn normally, beneath the glowing stuff. */
  drawUnder(ctx: CanvasRenderingContext2D) {
    for (const p of this.parts) {
      const f = p.life / p.max;
      if (p.k === SMOKE) {
        ctx.globalAlpha = 0.45 * f;
        ctx.fillStyle = '#3a3e4c';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.k === DEBRIS) {
        ctx.globalAlpha = Math.min(1, f * 2);
        ctx.fillStyle = f > 0.6 ? '#ffb060' : '#5a6070';
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillRect(-p.size, -p.size / 2, p.size * 2, p.size);
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
  }

  /** Sparks, glows and rings: additive. */
  drawOver(ctx: CanvasRenderingContext2D) {
    ctx.globalCompositeOperation = 'lighter';
    for (const p of this.parts) {
      const f = p.life / p.max;
      if (p.k === GLOW) drawGlow(ctx, p.color, p.x, p.y, p.size, f);
      else if (p.k === SPARK) {
        ctx.globalAlpha = Math.min(1, f * 1.5);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.size;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035);
        ctx.stroke();
      }
    }
    for (const r of this.rings) {
      ctx.globalAlpha = r.life / r.total;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.width * (r.life / r.total) + 0.5;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  drawPopups(ctx: CanvasRenderingContext2D) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const p of this.popups) {
      ctx.globalAlpha = Math.min(1, p.life * 2.5);
      ctx.font = p.big ? "900 18px 'Orbitron', sans-serif" : "700 11px 'Orbitron', sans-serif";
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
    ctx.globalAlpha = Math.min(0.85, this.flash);
    ctx.fillStyle = this.flashColor;
    ctx.fillRect(-20, -20, w + 40, h + 40);
    ctx.globalAlpha = 1;
  }
}
