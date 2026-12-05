/**
 * Scenery: the space base (rendered in chunks that are cached while on screen, so scorch marks
 * from destroyed targets stay put), its blinking lights, and the starfield + nebula behind it.
 */
import { CHUNK_H, CHUNK_ROWS, COLS, H, TILE, W, type StageTheme } from './constants';
import { HULL, TRENCH, solidAt, type Level } from './level';
import { hash2, rng } from './rng';
import { drawGlow, rgba } from './sprites';

const RES = 2; // chunk resolution: 2× virtual pixels

/** Screen y of a stage position. */
export const screenY = (p: number, scroll: number) => H - (p - scroll);

export class Base {
  private chunks = new Map<number, HTMLCanvasElement>();

  constructor(
    readonly level: Level,
    private readonly theme: StageTheme,
  ) {}

  draw(ctx: CanvasRenderingContext2D, scroll: number) {
    const first = Math.floor(scroll / CHUNK_H);
    const lastK = Math.floor((scroll + H) / CHUNK_H);
    for (const k of this.chunks.keys()) if (k < first - 1) this.chunks.delete(k);
    for (let k = first; k <= lastK; k++) {
      const top = screenY((k + 1) * CHUNK_H, scroll);
      ctx.drawImage(this.chunk(k), 0, top, W, CHUNK_H);
    }
  }

  /** Blinking lights along the hull edges (additive). */
  drawLights(ctx: CanvasRenderingContext2D, scroll: number, t: number) {
    for (const l of this.level.lights) {
      const y = screenY(l.p, scroll);
      if (y < -10 || y > H + 10) continue;
      const a = 0.5 + 0.5 * Math.sin(t * 3 + l.phase);
      drawGlow(ctx, this.theme.light, l.x, y, 9, a * a);
    }
  }

  /** A burnt crater where a target was destroyed: painted into the base for good. */
  scorch(x: number, p: number, r: number) {
    const k = Math.floor(p / CHUNK_H);
    for (const kk of [k - 1, k, k + 1]) {
      const c = this.chunks.get(kk);
      if (!c) continue;
      const g = c.getContext('2d')!;
      g.save();
      g.scale(RES, RES);
      const y = (kk + 1) * CHUNK_H - p;
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, 'rgba(10,8,8,0.95)');
      grad.addColorStop(0.5, 'rgba(30,20,16,0.7)');
      grad.addColorStop(1, 'rgba(30,20,16,0)');
      g.fillStyle = grad;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
      // glowing embers in the crater
      g.fillStyle = 'rgba(255,120,40,0.6)';
      for (let i = 0; i < 5; i++) {
        const a = Math.random() * 6.28;
        const d = Math.random() * r * 0.4;
        g.fillRect(x + Math.cos(a) * d, y + Math.sin(a) * d, 1.5, 1.5);
      }
      g.restore();
    }
  }

  private chunk(k: number) {
    let c = this.chunks.get(k);
    if (!c) {
      c = this.render(k);
      this.chunks.set(k, c);
    }
    return c;
  }

  private render(k: number) {
    const c = document.createElement('canvas');
    c.width = W * RES;
    c.height = CHUNK_H * RES;
    const g = c.getContext('2d')!;
    g.scale(RES, RES);
    const { rows } = this.level;
    const [hr, hg, hb] = this.theme.hull;
    const seed = this.level.seed;
    const row0 = k * CHUNK_ROWS;
    const yOf = (row: number) => (row0 + CHUNK_ROWS - 1 - row) * TILE;
    const solid = (col: number, row: number) => solidAt(rows, col, row);

    // 1. drop shadows: the base floats above space
    g.fillStyle = 'rgba(0,0,0,0.55)';
    for (let r = row0 - 2; r <= row0 + CHUNK_ROWS + 1; r++)
      for (let col = 0; col < COLS; col++) if (solid(col, r)) g.fillRect(col * TILE + 9, yOf(r) + 12, TILE, TILE);

    for (let r = row0 - 1; r <= row0 + CHUNK_ROWS; r++)
      for (let col = 0; col < COLS; col++) {
        const v = rows[r]?.[col];
        if (!v) continue;
        const x = col * TILE;
        const y = yOf(r);
        const h = hash2(col, r, seed);
        // 2. plate
        const shade = 0.82 + h * 0.3;
        if (v === TRENCH) {
          g.fillStyle = `rgb(${hr * 0.35},${hg * 0.35},${hb * 0.4})`;
          g.fillRect(x, y, TILE, TILE);
          g.fillStyle = 'rgba(0,0,0,0.35)';
          for (let i = 0; i < TILE; i += 8) g.fillRect(x, y + i, TILE, 3);
          g.fillStyle = rgba(this.theme.accent, 0.5);
          g.fillRect(x + TILE / 2 - 1, y, 2, TILE);
        } else {
          g.fillStyle = `rgb(${hr * shade},${hg * shade},${hb * shade})`;
          g.fillRect(x, y, TILE, TILE);
          g.strokeStyle = 'rgba(0,0,0,0.35)';
          g.lineWidth = 1;
          g.strokeRect(x + 0.5, y + 0.5, TILE - 1, TILE - 1);
          g.strokeStyle = 'rgba(255,255,255,0.07)';
          g.strokeRect(x + 1.5, y + 1.5, TILE - 3, TILE - 3);
          // rivets
          g.fillStyle = 'rgba(0,0,0,0.4)';
          for (const [dx, dy] of [[4, 4], [TILE - 5, 4], [4, TILE - 5], [TILE - 5, TILE - 5]]) g.fillRect(x + dx!, y + dy!, 1.5, 1.5);
        }
        // 3. bevels: lit from the top left
        const up = solid(col, r + 1);
        const down = solid(col, r - 1);
        const left = solid(col - 1, r);
        const right = solid(col + 1, r);
        g.fillStyle = 'rgba(255,255,255,0.28)';
        if (!up) g.fillRect(x, y, TILE, 2);
        if (!left) g.fillRect(x, y, 2, TILE);
        g.fillStyle = 'rgba(0,0,0,0.45)';
        if (!right) g.fillRect(x + TILE - 3, y, 3, TILE);
        if (!down) {
          // the base's side wall, seen at an angle
          g.fillStyle = `rgb(${hr * 0.45},${hg * 0.45},${hb * 0.5})`;
          g.fillRect(x, y + TILE - 7, TILE, 7);
          g.fillStyle = 'rgba(0,0,0,0.3)';
          for (let i = 3; i < TILE; i += 6) g.fillRect(x + i, y + TILE - 6, 2, 5);
        }
        if (v !== HULL) continue;
        // 4. details
        const interior = up && down && left && right;
        if (h < 0.07) {
          // vent grille
          g.fillStyle = 'rgba(0,0,0,0.5)';
          for (let i = 0; i < 5; i++) g.fillRect(x + 7, y + 7 + i * 4, TILE - 14, 2);
        } else if (h < 0.11 && interior) {
          // hatch
          g.strokeStyle = 'rgba(0,0,0,0.5)';
          g.lineWidth = 2;
          g.beginPath();
          g.arc(x + TILE / 2, y + TILE / 2, 9, 0, Math.PI * 2);
          g.stroke();
          g.strokeStyle = 'rgba(255,255,255,0.15)';
          g.lineWidth = 1;
          g.beginPath();
          g.arc(x + TILE / 2, y + TILE / 2, 6, 0, Math.PI * 2);
          g.stroke();
        } else if (h < 0.15 && (!up || !down)) {
          // hazard stripes along the edge
          g.save();
          g.beginPath();
          g.rect(x, y + (!up ? 3 : TILE - 13), TILE, 6);
          g.clip();
          for (let i = -8; i < TILE; i += 8) {
            g.fillStyle = '#ffcc33';
            g.beginPath();
            g.moveTo(x + i, y + TILE);
            g.lineTo(x + i + 4, y + TILE);
            g.lineTo(x + i + 4 + TILE, y);
            g.lineTo(x + i + TILE, y);
            g.fill();
          }
          g.restore();
        } else if (h < 0.19) {
          // glowing grate
          g.shadowColor = this.theme.accent;
          g.shadowBlur = 8;
          g.fillStyle = rgba(this.theme.accent, 0.85);
          g.fillRect(x + 10, y + 13, TILE - 20, 6);
          g.shadowBlur = 0;
          g.fillStyle = 'rgba(0,0,0,0.5)';
          for (let i = 12; i < TILE - 10; i += 3) g.fillRect(x + i, y + 13, 1, 6);
        } else if (h < 0.25) {
          // pipe run
          g.fillStyle = 'rgba(0,0,0,0.35)';
          g.fillRect(x, y + 20, TILE, 7);
          g.fillStyle = `rgb(${hr * 1.25},${hg * 1.25},${hb * 1.25})`;
          g.fillRect(x, y + 19, TILE, 5);
          g.fillStyle = 'rgba(255,255,255,0.3)';
          g.fillRect(x, y + 19, TILE, 1);
        } else if (h < 0.28 && interior) {
          // panel number
          g.fillStyle = 'rgba(255,255,255,0.18)';
          g.font = "700 9px 'Orbitron', sans-serif";
          g.fillText(String(Math.floor(h * 900) % 90).padStart(2, '0'), x + 6, y + 14);
        }
      }
    return c;
  }
}

/** Parallax starfield + a soft nebula. `warp` streaks the stars for the jump between stages. */
export class Backdrop {
  private stars: { x: number; y: number; z: number }[] = [];
  private nebula: HTMLCanvasElement;
  private neb = 0;

  constructor(theme: StageTheme, seed: number) {
    const r = rng(seed);
    for (let i = 0; i < 140; i++) this.stars.push({ x: r() * W, y: r() * H, z: r() });
    this.nebula = document.createElement('canvas');
    this.nebula.width = W;
    this.nebula.height = H * 2;
    const g = this.nebula.getContext('2d')!;
    for (let i = 0; i < 14; i++) {
      const x = r() * W;
      // keep it seamless: draw each blob twice, one screen-pair apart
      const y = r() * H * 2;
      const rad = 80 + r() * 200;
      for (const yy of [y, y - H * 2, y + H * 2]) {
        const grad = g.createRadialGradient(x, yy, 0, x, yy, rad);
        grad.addColorStop(0, rgba(i % 3 ? theme.nebula : '#203a7a', 0.22 + r() * 0.15));
        grad.addColorStop(1, rgba(theme.nebula, 0));
        g.fillStyle = grad;
        g.fillRect(x - rad, yy - rad, rad * 2, rad * 2);
      }
    }
  }

  update(dt: number, speed: number, warp: number) {
    this.neb = (this.neb + dt * (speed * 0.12 + warp * 60)) % (H * 2);
    for (const s of this.stars) {
      s.y += dt * (12 + s.z * 30 + speed * (0.15 + s.z * 0.35) + warp * (300 + s.z * 900));
      if (s.y > H + 20) {
        s.y -= H + 40;
        s.x = Math.random() * W;
      }
    }
  }

  draw(ctx: CanvasRenderingContext2D, warp: number) {
    ctx.fillStyle = '#03040c';
    ctx.fillRect(-20, -20, W + 40, H + 40);
    ctx.drawImage(this.nebula, 0, this.neb - H * 2);
    ctx.drawImage(this.nebula, 0, this.neb);
    for (const s of this.stars) {
      const b = 0.35 + s.z * 0.65;
      ctx.fillStyle = `rgba(${200 + s.z * 55},${215 + s.z * 40},255,${b})`;
      const len = 1 + warp * (20 + s.z * 60);
      const size = 0.6 + s.z * 1.2;
      ctx.fillRect(s.x, s.y - len, size, len + size);
    }
  }
}
