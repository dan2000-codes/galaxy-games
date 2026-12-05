/**
 * Drawing. The static table (space backdrop, glass playfield, neon walls, insert outlines, art)
 * is painted once into a cached canvas at the screen's resolution; the live parts (lights,
 * bumpers, the black hole, flippers, balls, effects, the display) are drawn over it each frame.
 */
import { FLIPPER, H, HEADER, PLUNGER, W } from './constants';
import { drawGlow, rgba } from './fx';
import type { Game } from './Game';
import { flipperTip, type Flipper } from './physics';
import { CX, type Table } from './table';

const FONT = "'Orbitron', sans-serif";
const LETTERS = ['S', 'T', 'A', 'R'];
const MULT_X = (i: number) => 173 + i * 30;
const MULT_Y = 708;
/** Extra-ball and 2× lights, either side of the jackpot arrow. */
const EB = { x: CX - 40, y: 556 };
const X2 = { x: CX + 40, y: 556 };

/** Seeded random for the static art, so it looks the same every time. */
function seeded(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

interface Twinkle {
  x: number;
  y: number;
  phase: number;
  size: number;
  color: string;
}

export class Renderer {
  private art: HTMLCanvasElement | null = null;
  private artRs = 0;
  private twinkles: Twinkle[] = [];
  private disc: { r: number; a: number; speed: number; size: number; color: string }[] = [];
  private ballSprite: HTMLCanvasElement | null = null;
  private shooting: { x: number; y: number; vx: number; vy: number; life: number } | null = null;

  constructor() {
    const r = seeded(7);
    for (let i = 0; i < 46; i++)
      this.twinkles.push({ x: 24 + r() * 450, y: HEADER + r() * 860, phase: r() * 6.28, size: 3 + r() * 6, color: ['#ffffff', '#9fe8ff', '#ffd2f4'][i % 3]! });
    for (let i = 0; i < 70; i++)
      this.disc.push({ r: 16 + r() * 26, a: r() * 6.28, speed: 1.5 + r() * 2.5, size: 1 + r() * 2, color: ['#ff9a3d', '#ff4fd8', '#ffdd33', '#9d8cff'][i % 4]! });
  }

  draw(ctx: CanvasRenderingContext2D, g: Game, rs: number) {
    ctx.setTransform(rs, 0, 0, rs, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    if (!this.art || this.artRs !== rs) {
      this.art = this.paintArt(g.table, rs);
      this.artRs = rs;
    }
    const off = g.fx.offset();
    ctx.save();
    ctx.translate(off.x, off.y);
    ctx.drawImage(this.art, 0, 0, W, H);

    ctx.globalCompositeOperation = 'lighter';
    this.drawTwinkles(ctx, g);
    this.drawInserts(ctx, g);
    ctx.globalCompositeOperation = 'source-over';
    this.drawBlackHole(ctx, g);
    this.drawTargets(ctx, g);
    this.drawSlings(ctx, g);
    this.drawBumpers(ctx, g);
    this.drawSpinner(ctx, g);
    this.drawPlunger(ctx, g);
    this.drawGate(ctx, g);
    this.drawBalls(ctx, g);
    for (const [k, f] of g.table.flippers.entries()) this.drawFlipper(ctx, f, g.flipFlash[k]!, g);
    this.drawRim(ctx, g);
    g.fx.draw(ctx);
    ctx.restore();

    this.drawHeader(ctx, g, rs);
    g.fx.drawFlash(ctx, W, H);
    if (g.state === 'attract') this.drawAttract(ctx, g);
    if (g.paused) this.drawPaused(ctx, g);
  }

  // ================================================================== static art

  private paintArt(T: Table, rs: number) {
    const c = document.createElement('canvas');
    c.width = Math.ceil(W * rs);
    c.height = Math.ceil(H * rs);
    const g = c.getContext('2d')!;
    g.scale(rs, rs);
    const r = seeded(42);

    // deep space
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#07051a');
    bg.addColorStop(0.5, '#0b0830');
    bg.addColorStop(1, '#040312');
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    const nebula = (x: number, y: number, rad: number, color: string, a: number) => {
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, rgba(color, a));
      gr.addColorStop(1, rgba(color, 0));
      g.fillStyle = gr;
      g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    };
    nebula(120, 300, 260, '#5a1a8a', 0.45);
    nebula(380, 560, 280, '#1a3a8a', 0.4);
    nebula(200, 780, 220, '#8a1a5a', 0.35);
    nebula(330, 220, 160, '#1a6a8a', 0.3);
    for (let i = 0; i < 420; i++) {
      const s = r();
      g.fillStyle = `rgba(255,255,255,${0.2 + s * 0.7})`;
      g.fillRect(r() * W, r() * H, s * 1.6 + 0.3, s * 1.6 + 0.3);
    }

    // playfield glass, clipped to the outer wall
    g.save();
    g.beginPath();
    const outer = T.walls[0]!.points;
    g.moveTo(outer[0]![0], outer[0]![1]);
    for (const [x, y] of outer) g.lineTo(x, y);
    g.closePath();
    g.clip();
    g.fillStyle = 'rgba(8,10,34,0.5)';
    g.fillRect(0, 0, W, H);
    // a galaxy swirling around the black hole
    for (let i = 0; i < 900; i++) {
      const arm = i % 3;
      const t = r() * 3.2;
      const a = t * 1.9 + (arm * Math.PI * 2) / 3 + (r() - 0.5) * 0.45;
      const d = 30 + t * 62 + (r() - 0.5) * 20;
      const x = T.hole.x + Math.cos(a) * d;
      const y = T.hole.y + Math.sin(a) * d * 0.9;
      g.fillStyle = rgba(['#9d8cff', '#ff4fd8', '#5ff3f0'][arm]!, 0.12 + r() * 0.25);
      const s = 0.6 + r() * 1.8;
      g.fillRect(x, y, s, s);
    }
    // star-map grid
    g.strokeStyle = 'rgba(95,243,240,0.07)';
    g.lineWidth = 1;
    for (const rad of [70, 140, 210, 280, 350]) {
      g.beginPath();
      g.arc(T.hole.x, T.hole.y, rad, 0, Math.PI * 2);
      g.stroke();
    }
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      g.beginPath();
      g.moveTo(T.hole.x + Math.cos(a) * 40, T.hole.y + Math.sin(a) * 40);
      g.lineTo(T.hole.x + Math.cos(a) * 420, T.hole.y + Math.sin(a) * 420);
      g.stroke();
    }
    // a big ringed planet behind the lower playfield
    nebula(110, 905, 90, '#ff9a3d', 0.18);
    const pg = g.createRadialGradient(90, 880, 10, 110, 905, 80);
    pg.addColorStop(0, 'rgba(255,170,90,0.35)');
    pg.addColorStop(1, 'rgba(120,40,60,0.2)');
    g.fillStyle = pg;
    g.beginPath();
    g.arc(110, 905, 70, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(255,210,160,0.25)';
    g.lineWidth = 3;
    g.beginPath();
    g.ellipse(110, 905, 120, 22, -0.25, 0, Math.PI * 2);
    g.stroke();
    g.restore();

    // constellation art (dim)
    g.setLineDash([3, 5]);
    g.strokeStyle = 'rgba(255,79,216,0.25)';
    g.lineWidth = 1.2;
    g.beginPath();
    T.constellation.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.stroke();
    g.setLineDash([]);
    for (const [x, y] of T.constellation) this.star(g, x, y, 6, 'rgba(255,79,216,0.35)');
    this.label(g, 'CONSTELLATION', 217, 655, 7, 'rgba(255,79,216,0.55)');

    // insert outlines (unlit)
    LETTERS.forEach((l, i) => this.insertCircle(g, [167, 211, 255, 299][i]!, 232, 11, '#ffdd33', l, false));
    for (let i = 0; i < 5; i++) this.insertCircle(g, MULT_X(i), MULT_Y, 10, '#ff9a3d', `${i + 2}X`, false);
    this.arrow(g, CX, 548, 0, '#ffdd33', false);
    this.insertCircle(g, EB.x, EB.y, 11, '#7cff6b', 'EB', false);
    this.insertCircle(g, X2.x, X2.y, 12, '#5ff3f0', '2X', false);
    this.arrow(g, 92, 560, -0.6, '#9d8cff', false);
    this.arrow(g, 2 * CX - 92, 560, 0.6, '#9d8cff', false);
    this.insertCircle(g, CX, 880, 12, '#5ff3f0', '', false);
    for (const [x, y] of [[211, 452], [CX, 446], [255, 452]] as const) this.insertCircle(g, x, y, 4, '#9d8cff', '', false);
    this.label(g, 'SHOOT AGAIN', CX, 900, 6, 'rgba(95,243,240,0.5)');
    this.label(g, 'BLACK HOLE', CX, 528, 7, 'rgba(157,140,255,0.7)');
    this.label(g, 'WARP', 2 * CX - 92, 445, 8, 'rgba(95,243,240,0.6)');
    this.label(g, 'ORBIT', 92, 585, 6, 'rgba(157,140,255,0.6)');
    this.label(g, 'ORBIT', 2 * CX - 92, 585, 6, 'rgba(157,140,255,0.6)');

    // bumper skirts
    for (const b of T.bumpers) {
      g.fillStyle = '#0a0c1e';
      g.beginPath();
      g.arc(b.x, b.y, b.r + 7, 0, Math.PI * 2);
      g.fill();
      g.shadowColor = b.glow;
      g.shadowBlur = 12;
      g.strokeStyle = b.glow;
      g.lineWidth = 2;
      g.stroke();
      g.shadowBlur = 0;
    }
    // black hole socket
    g.fillStyle = '#020108';
    g.beginPath();
    g.arc(T.hole.x, T.hole.y, 30, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(157,140,255,0.6)';
    g.lineWidth = 1.5;
    g.stroke();

    // slingshot bodies
    for (const s of T.slings) {
      g.beginPath();
      g.moveTo(...s.a);
      g.lineTo(...s.b);
      g.lineTo(...s.c);
      g.closePath();
      const sg = g.createLinearGradient(s.a[0], s.a[1], s.c[0], s.c[1]);
      sg.addColorStop(0, '#2a0f3a');
      sg.addColorStop(1, '#120820');
      g.fillStyle = sg;
      g.fill();
    }

    // plunger lane
    g.fillStyle = 'rgba(95,243,240,0.05)';
    g.fillRect(446, 392, 34, 548);
    this.label(g, 'LAUNCH', 463, 860, 6, 'rgba(95,243,240,0.5)', -Math.PI / 2);

    // neon walls
    for (const w of T.walls) this.neon(g, w.points, w.color, w.color === '#ffdd33' ? 2 : 3);
    for (const s of T.slings) this.neon(g, [s.a, s.b, s.c, s.a], '#ff4fd8', 3);
    for (const p of T.posts) {
      g.fillStyle = '#d8e0f0';
      g.beginPath();
      g.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = 'rgba(0,0,0,0.5)';
      g.lineWidth = 1;
      g.stroke();
    }

    // apron
    const apron = (pts: [number, number][]) => {
      g.beginPath();
      pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.closePath();
      const ag = g.createLinearGradient(0, 860, 0, H);
      ag.addColorStop(0, '#1c2240');
      ag.addColorStop(1, '#0a0c1a');
      g.fillStyle = ag;
      g.fill();
      g.strokeStyle = 'rgba(95,243,240,0.5)';
      g.lineWidth = 1.5;
      g.stroke();
    };
    apron([[20, H], [20, 875], [136, 875], [176, H]]);
    apron([[446, H], [446, 875], [2 * CX - 136, 875], [2 * CX - 176, H]]);
    g.font = `900 13px ${FONT}`;
    g.textAlign = 'center';
    g.fillStyle = 'rgba(95,243,240,0.5)';
    g.fillText('STAR', 80, 925);
    g.fillStyle = 'rgba(255,79,216,0.5)';
    g.fillText('BALL', 2 * CX - 80, 925);

    // the backbox header
    const hb = g.createLinearGradient(0, 0, 0, HEADER);
    hb.addColorStop(0, '#16102e');
    hb.addColorStop(1, '#0a0818');
    g.fillStyle = hb;
    g.fillRect(0, 0, W, HEADER);
    g.shadowColor = '#ff4fd8';
    g.shadowBlur = 10;
    g.fillStyle = '#ff4fd8';
    g.fillRect(0, HEADER - 3, W, 2);
    g.shadowBlur = 0;
    // display bezel
    g.fillStyle = '#05030a';
    g.strokeStyle = '#5a5070';
    g.lineWidth = 3;
    this.roundRect(g, 64, 8, 372, 86, 8);
    g.fill();
    g.stroke();
    // little planets in the corners of the backbox
    for (const [x, y, rad, col] of [[30, 76, 14, '#ff9a3d'], [470, 76, 12, '#4fb4ff']] as const) {
      const p = g.createRadialGradient(x - rad * 0.4, y - rad * 0.4, 1, x, y, rad);
      p.addColorStop(0, '#ffffff');
      p.addColorStop(0.3, col);
      p.addColorStop(1, '#100818');
      g.fillStyle = p;
      g.beginPath();
      g.arc(x, y, rad, 0, Math.PI * 2);
      g.fill();
    }
    return c;
  }

  private neon(g: CanvasRenderingContext2D, pts: [number, number][], color: string, width: number) {
    const path = () => {
      g.beginPath();
      pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    };
    g.lineCap = 'round';
    g.lineJoin = 'round';
    path();
    g.strokeStyle = '#05060f';
    g.lineWidth = width + 5;
    g.stroke();
    g.shadowColor = color;
    g.shadowBlur = 14;
    path();
    g.strokeStyle = color;
    g.lineWidth = width;
    g.stroke();
    g.shadowBlur = 0;
    path();
    g.strokeStyle = 'rgba(255,255,255,0.7)';
    g.lineWidth = 0.8;
    g.stroke();
  }

  private label(g: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color: string, rot = 0) {
    g.save();
    g.translate(x, y);
    g.rotate(rot);
    g.font = `800 ${size}px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = color;
    g.fillText(text, 0, 0);
    g.restore();
  }

  private roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }

  private star(g: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string) {
    g.beginPath();
    for (let k = 0; k < 10; k++) {
      const rr = k % 2 ? r * 0.42 : r;
      const a = (k / 10) * Math.PI * 2 - Math.PI / 2;
      g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    g.closePath();
    g.fillStyle = fill;
    g.fill();
  }

  /** An insert light: a round lens with a label. `lit` draws it glowing. */
  private insertCircle(g: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, text: string, lit: boolean, a = 1) {
    if (lit) {
      drawGlow(g, color, x, y, r * 3, 0.7 * a);
      const lg = g.createRadialGradient(x - r * 0.3, y - r * 0.3, 1, x, y, r);
      lg.addColorStop(0, '#ffffff');
      lg.addColorStop(0.5, color);
      lg.addColorStop(1, rgba(color, 0.6));
      g.globalAlpha = a;
      g.fillStyle = lg;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
      g.globalAlpha = 1;
    } else {
      g.fillStyle = rgba(color, 0.12);
      g.strokeStyle = rgba(color, 0.45);
      g.lineWidth = 1;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }
    if (text) {
      g.font = `900 ${r * 0.85}px ${FONT}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = lit ? rgba('#10101a', a) : rgba(color, 0.55);
      g.fillText(text, x, y + 0.5);
    }
  }

  private arrow(g: CanvasRenderingContext2D, x: number, y: number, rot: number, color: string, lit: boolean, a = 1) {
    g.save();
    g.translate(x, y);
    g.rotate(rot);
    if (lit) drawGlow(g, color, 0, 0, 30, 0.7 * a);
    g.beginPath();
    g.moveTo(0, -14);
    g.lineTo(11, 4);
    g.lineTo(4, 4);
    g.lineTo(4, 13);
    g.lineTo(-4, 13);
    g.lineTo(-4, 4);
    g.lineTo(-11, 4);
    g.closePath();
    if (lit) {
      g.globalAlpha = a;
      g.fillStyle = color;
      g.fill();
      g.globalAlpha = 1;
    } else {
      g.fillStyle = rgba(color, 0.12);
      g.fill();
      g.strokeStyle = rgba(color, 0.45);
      g.lineWidth = 1;
      g.stroke();
    }
    g.restore();
  }

  // ================================================================== live parts

  private drawTwinkles(ctx: CanvasRenderingContext2D, g: Game) {
    for (const s of this.twinkles) {
      const a = Math.pow(0.5 + 0.5 * Math.sin(g.t * 2 + s.phase), 6);
      drawGlow(ctx, s.color, s.x, s.y, s.size, a * 0.9);
    }
    // the odd shooting star across the backdrop
    if (!this.shooting && Math.random() < 0.004)
      this.shooting = { x: 40 + Math.random() * 300, y: HEADER + Math.random() * 300, vx: 400 + Math.random() * 200, vy: 180 + Math.random() * 120, life: 0.8 };
    const s = this.shooting;
    if (s) {
      s.life -= 1 / 60;
      s.x += s.vx / 60;
      s.y += s.vy / 60;
      ctx.strokeStyle = `rgba(255,255,255,${s.life})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(s.x - s.vx * 0.12, s.y - s.vy * 0.12);
      ctx.stroke();
      drawGlow(ctx, '#9fe8ff', s.x, s.y, 8, s.life);
      if (s.life <= 0) this.shooting = null;
    }
  }

  private drawInserts(ctx: CanvasRenderingContext2D, g: Game) {
    const r = g.rules;
    const t = g.t;
    const blink = (hz: number) => Math.floor(t * hz) % 2 === 0;
    // light shows: everything chases
    const show = g.state === 'attract' || g.lightShow > 0;
    const chase = (k: number) => show && Math.floor(t * 12 - k) % 4 === 0;
    const inPlunger = g.balls.some((b) => b.x > 446 && b.y > 700);

    LETTERS.forEach((l, i) => {
      const skill = inPlunger && g.state === 'play' && r.skillLane === i;
      const lit = r.lanes[i] || chase(i) || (g.laneFlash > 0 && blink(10)) || (skill && blink(5));
      this.insertCircle(ctx, [167, 211, 255, 299][i]!, 232, 11, '#ffdd33', l, !!lit);
    });
    for (let i = 0; i < 5; i++) this.insertCircle(ctx, MULT_X(i), MULT_Y, 10, '#ff9a3d', `${i + 2}X`, r.mult >= i + 2 || chase(i + 4));
    this.arrowLit(ctx, CX, 548, 0, '#ffdd33', ((r.jackpotLit || r.multiball) && blink(4)) || chase(9));
    this.insertCircle(ctx, EB.x, EB.y, 11, '#7cff6b', 'EB', (r.extraBallLit && blink(3)) || chase(10));
    this.insertCircle(ctx, X2.x, X2.y, 12, '#5ff3f0', '2X', (r.x2 > 5 || (r.x2 > 0 && blink(6))) || chase(11));
    const orbitLit = (r.comboT > 0 && blink(5)) || (r.multiball && blink(2));
    this.arrowLit(ctx, 92, 560, -0.6, '#9d8cff', orbitLit || chase(12));
    this.arrowLit(ctx, 2 * CX - 92, 560, 0.6, '#9d8cff', orbitLit || chase(13));
    this.insertCircle(ctx, CX, 880, 12, '#5ff3f0', '', r.extraBalls > 0 || (g.ballSave > 0 && blink(4)) || chase(14));
    [[211, 452], [CX, 446], [255, 452]].forEach(([x, y], k) => this.insertCircle(ctx, x!, y!, 4, '#9d8cff', '', r.holeCount % 3 > k || chase(15 + k)));

    // constellation stars light as targets drop; the whole figure glows when complete
    const T = g.table;
    if (g.constellationT > 0) {
      ctx.strokeStyle = rgba('#ff4fd8', Math.min(1, g.constellationT));
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      T.constellation.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
    }
    T.constellation.forEach(([x, y], k) => {
      if (r.drops[k] || g.dropDown[k] || g.constellationT > 0 || chase(k + 3)) {
        drawGlow(ctx, '#ff4fd8', x, y, 22, 0.8);
        drawGlow(ctx, '#ffffff', x, y, 7, 1);
      }
    });
    // warp drive: speed lines down the table
    if (r.x2 > 0 || g.warpFlash > 0) {
      for (let k = 0; k < 8; k++) {
        const y = HEADER + ((t * 700 + k * 120) % 860);
        ctx.strokeStyle = rgba('#5ff3f0', 0.18);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(30 + k * 52, y);
        ctx.lineTo(30 + k * 52, y + 40);
        ctx.stroke();
      }
    }
  }

  private arrowLit(ctx: CanvasRenderingContext2D, x: number, y: number, rot: number, color: string, lit: boolean) {
    if (lit) this.arrow(ctx, x, y, rot, color, true);
  }

  private drawBlackHole(ctx: CanvasRenderingContext2D, g: Game) {
    const h = g.table.hole;
    const t = g.t;
    const hot = g.holeGlow > 0 || g.rules.jackpotLit || g.rules.multiball;
    ctx.globalCompositeOperation = 'lighter';
    drawGlow(ctx, '#9d8cff', h.x, h.y, 56 + Math.sin(t * 3) * 4, 0.35 + g.holeGlow * 0.6);
    if (hot) drawGlow(ctx, g.rules.jackpotLit || g.rules.multiball ? '#ffdd33' : '#ff4fd8', h.x, h.y, 50, 0.4 + 0.3 * Math.sin(t * 6));
    // accretion disc
    for (const d of this.disc) {
      const a = d.a + t * d.speed * (1 + g.holeGlow * 2);
      const x = h.x + Math.cos(a) * d.r;
      const y = h.y + Math.sin(a) * d.r * 0.92;
      drawGlow(ctx, d.color, x, y, d.size * 3, 0.55);
    }
    // lensing ring
    ctx.strokeStyle = rgba('#ffffff', 0.25 + g.holeGlow * 0.5);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(h.x, h.y, 20 + Math.sin(t * 4) * 1.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalCompositeOperation = 'source-over';
    // the event horizon
    const core = ctx.createRadialGradient(h.x, h.y, 2, h.x, h.y, 19);
    core.addColorStop(0, '#000000');
    core.addColorStop(0.75, '#05020c');
    core.addColorStop(1, 'rgba(40,10,60,0)');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(h.x, h.y, 19, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawBumpers(ctx: CanvasRenderingContext2D, g: Game) {
    const storm = g.rules.storm > 0;
    g.table.bumpers.forEach((b, k) => {
      const f = g.bumperFlash[k]!;
      const s = 1 + f * 0.12;
      ctx.globalCompositeOperation = 'lighter';
      drawGlow(ctx, b.glow, b.x, b.y, b.r * 2.2, 0.3 + f * 0.8 + (storm ? 0.3 + 0.3 * Math.sin(g.t * 12 + k) : 0));
      ctx.globalCompositeOperation = 'source-over';
      // planet cap
      const p = ctx.createRadialGradient(b.x - b.r * 0.4, b.y - b.r * 0.4, 2, b.x, b.y, b.r * s);
      p.addColorStop(0, f > 0.3 ? '#ffffff' : rgba('#ffffff', 0.9));
      p.addColorStop(0.35, b.color);
      p.addColorStop(1, '#120a20');
      ctx.fillStyle = p;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r * s, 0, Math.PI * 2);
      ctx.fill();
      // bands (gas giant) and a tilted ring
      ctx.save();
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r * s, 0, Math.PI * 2);
      ctx.clip();
      ctx.strokeStyle = 'rgba(0,0,0,0.18)';
      ctx.lineWidth = 3;
      for (const dy of [-10, -2, 7]) {
        ctx.beginPath();
        ctx.moveTo(b.x - b.r, b.y + dy + Math.sin(g.t + k) * 1.5);
        ctx.lineTo(b.x + b.r, b.y + dy - 3);
        ctx.stroke();
      }
      ctx.restore();
      ctx.strokeStyle = rgba(b.glow, 0.85);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(b.x, b.y, b.r * 1.45 * s, b.r * 0.38 * s, -0.35 + k * 0.3, 0, Math.PI * 2);
      ctx.stroke();
      if (f > 0) {
        ctx.globalCompositeOperation = 'lighter';
        drawGlow(ctx, '#ffffff', b.x, b.y, b.r * 1.2, f);
        ctx.globalCompositeOperation = 'source-over';
      }
    });
  }

  private drawSlings(ctx: CanvasRenderingContext2D, g: Game) {
    g.table.slings.forEach((s, k) => {
      const f = g.slingFlash[k]!;
      // the rubber on the kicker face bows out when it fires
      const mx = (s.a[0] + s.c[0]) / 2 + (k ? -1 : 1) * f * 6;
      const my = (s.a[1] + s.c[1]) / 2 - f * 4;
      ctx.strokeStyle = f > 0 ? '#ffffff' : '#ffd2f4';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(...s.a);
      ctx.quadraticCurveTo(mx, my, ...s.c);
      ctx.stroke();
      if (f > 0) {
        ctx.globalCompositeOperation = 'lighter';
        drawGlow(ctx, '#ff4fd8', mx, my, 46, f);
        ctx.globalCompositeOperation = 'source-over';
      }
    });
  }

  private drawTargets(ctx: CanvasRenderingContext2D, g: Game) {
    const T = g.table;
    T.drops.forEach((d, k) => {
      const down = g.dropAnim[k]!;
      const h = (d.by - d.ay) * (1 - down);
      ctx.fillStyle = '#1a0a20';
      ctx.fillRect(d.ax - 1, d.ay, 9, d.by - d.ay);
      if (h <= 0.5) return;
      const y = d.ay + (d.by - d.ay - h) / 2;
      const tg = ctx.createLinearGradient(d.ax, 0, d.ax + 8, 0);
      tg.addColorStop(0, '#ff4fd8');
      tg.addColorStop(1, '#7a1a6a');
      ctx.fillStyle = tg;
      ctx.fillRect(d.ax, y, 7, h);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(d.ax, y, 1.5, h);
      ctx.globalCompositeOperation = 'lighter';
      drawGlow(ctx, '#ff4fd8', d.ax + 4, y + h / 2, 12, 0.35);
      ctx.globalCompositeOperation = 'source-over';
    });
    T.warps.forEach((d, k) => {
      const lit = g.rules.warps[k] || (g.warpFlash > 0 && Math.floor(g.t * 10) % 2 === 0);
      const tg = ctx.createLinearGradient(d.ax - 8, 0, d.ax, 0);
      tg.addColorStop(0, lit ? '#9ffcff' : '#1a5a6a');
      tg.addColorStop(1, lit ? '#5ff3f0' : '#0a2a34');
      ctx.fillStyle = tg;
      ctx.fillRect(d.ax - 7, d.ay, 7, d.by - d.ay);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(d.ax - 1.5, d.ay, 1.5, d.by - d.ay);
      if (lit) {
        ctx.globalCompositeOperation = 'lighter';
        drawGlow(ctx, '#5ff3f0', d.ax - 4, (d.ay + d.by) / 2, 22, 0.8);
        ctx.globalCompositeOperation = 'source-over';
      }
    });
  }

  private drawSpinner(ctx: CanvasRenderingContext2D, g: Game) {
    const s = g.table.spinner;
    const w = Math.abs(Math.cos(g.spinner.angle)) * 7 + 1;
    const y = s.ay;
    ctx.fillStyle = '#c8d4ee';
    ctx.fillRect(s.ax, y - w / 2, s.bx - s.ax, w);
    ctx.fillStyle = '#ffdd33';
    ctx.fillRect(s.ax, y - 0.5, s.bx - s.ax, 1);
    if (g.spinner.speed) {
      ctx.globalCompositeOperation = 'lighter';
      drawGlow(ctx, '#ffdd33', (s.ax + s.bx) / 2, y, 22, Math.min(1, Math.abs(g.spinner.speed) / 20));
      ctx.globalCompositeOperation = 'source-over';
    }
  }

  private drawPlunger(ctx: CanvasRenderingContext2D, g: Game) {
    const pull = g.plunger * 22;
    const top = PLUNGER.rest + 12 + pull;
    // spring
    ctx.strokeStyle = '#8a94ac';
    ctx.lineWidth = 2;
    ctx.beginPath();
    const coils = 7;
    for (let k = 0; k <= coils * 2; k++) {
      const y = top + 6 + (k / (coils * 2)) * (H - top - 6);
      ctx.lineTo(PLUNGER.x + (k % 2 ? 7 : -7), y);
    }
    ctx.stroke();
    // tip
    const pg = ctx.createLinearGradient(PLUNGER.x - 9, 0, PLUNGER.x + 9, 0);
    pg.addColorStop(0, '#5a6278');
    pg.addColorStop(0.5, '#f0f4ff');
    pg.addColorStop(1, '#5a6278');
    ctx.fillStyle = pg;
    ctx.fillRect(PLUNGER.x - 9, top, 18, 7);
    if (g.plunger > 0) {
      ctx.globalCompositeOperation = 'lighter';
      drawGlow(ctx, g.plunger > 0.95 ? '#ffffff' : '#5ff3f0', PLUNGER.x, top, 16 + g.plunger * 22, 0.5 + g.plunger * 0.5);
      ctx.globalCompositeOperation = 'source-over';
    }
  }

  private drawGate(ctx: CanvasRenderingContext2D, g: Game) {
    const s = g.table.gate;
    ctx.strokeStyle = '#c8d4ee';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(s.ax, s.ay);
    ctx.lineTo(s.bx, s.by);
    ctx.stroke();
  }

  private ball() {
    if (this.ballSprite) return this.ballSprite;
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    const r = 30;
    const base = g.createRadialGradient(24, 22, 2, 32, 32, r);
    base.addColorStop(0, '#ffffff');
    base.addColorStop(0.25, '#e6ecf8');
    base.addColorStop(0.65, '#7a849c');
    base.addColorStop(1, '#1a1e2c');
    g.fillStyle = base;
    g.beginPath();
    g.arc(32, 32, r, 0, Math.PI * 2);
    g.fill();
    // neon reflections from the table
    g.globalCompositeOperation = 'lighter';
    const refl = g.createLinearGradient(0, 40, 0, 62);
    refl.addColorStop(0, 'rgba(255,79,216,0)');
    refl.addColorStop(1, 'rgba(255,79,216,0.55)');
    g.fillStyle = refl;
    g.beginPath();
    g.arc(32, 32, r, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(95,243,240,0.35)';
    g.beginPath();
    g.ellipse(44, 40, 6, 3, -0.6, 0, Math.PI * 2);
    g.fill();
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = 'rgba(255,255,255,0.95)';
    g.beginPath();
    g.ellipse(23, 20, 7, 4.5, -0.7, 0, Math.PI * 2);
    g.fill();
    this.ballSprite = c;
    return c;
  }

  private drawBalls(ctx: CanvasRenderingContext2D, g: Game) {
    const sprite = this.ball();
    for (const b of g.balls) {
      const speed = Math.hypot(b.vx, b.vy);
      // comet trail: cyan, turning white then pink as it speeds up
      const color = speed > 1500 ? '#ff4fd8' : speed > 800 ? '#ffffff' : '#5ff3f0';
      ctx.globalCompositeOperation = 'lighter';
      b.trail.forEach((p, k) => {
        const f = 1 - k / b.trail.length;
        drawGlow(ctx, color, p.x, p.y, b.r * (0.6 + f * 1.2), f * Math.min(1, speed / 900) * 0.55);
      });
      drawGlow(ctx, '#9fe8ff', b.x, b.y, b.r * 2.2, 0.25);
      ctx.globalCompositeOperation = 'source-over';
      let r = b.r;
      if (b.captured) r *= Math.max(0.15, b.capR / 20);
      // a soft shadow, offset away from the light
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath();
      ctx.arc(b.x + 3, b.y + 4, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.drawImage(sprite, b.x - r, b.y - r, r * 2, r * 2);
    }
  }

  private drawFlipper(ctx: CanvasRenderingContext2D, f: Flipper, flash: number, g: Game) {
    const tip = flipperTip(f);
    const a = f.angle;
    const n = { x: -Math.sin(a), y: Math.cos(a) };
    const { r1, r2 } = FLIPPER;
    const path = () => {
      ctx.beginPath();
      ctx.moveTo(f.px + n.x * r1, f.py + n.y * r1);
      ctx.lineTo(tip.x + n.x * r2, tip.y + n.y * r2);
      ctx.arc(tip.x, tip.y, r2, a + Math.PI / 2, a - Math.PI / 2, true);
      ctx.lineTo(f.px - n.x * r1, f.py - n.y * r1);
      ctx.arc(f.px, f.py, r1, a - Math.PI / 2, a + Math.PI / 2, true);
      ctx.closePath();
    };
    const lit = f.held || flash > 0;
    const color = g.rules.tilted ? '#ff4f4f' : '#ff4fd8';
    ctx.shadowColor = color;
    ctx.shadowBlur = lit ? 18 : 8;
    path();
    const fg = ctx.createLinearGradient(f.px + n.x * r1, f.py + n.y * r1, f.px - n.x * r1, f.py - n.y * r1);
    fg.addColorStop(0, '#f4f6ff');
    fg.addColorStop(1, '#8890a8');
    ctx.fillStyle = fg;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = lit ? '#ffffff' : color;
    ctx.lineWidth = 2.2;
    ctx.stroke();
    // a rubber band edge and the pivot
    ctx.fillStyle = '#20243a';
    ctx.beginPath();
    ctx.arc(f.px, f.py, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  /** The table's rim light: a coloured pulse during modes. */
  private drawRim(ctx: CanvasRenderingContext2D, g: Game) {
    const r = g.rules;
    const color = r.multiball ? '#ff4fd8' : r.x2 > 0 ? '#5ff3f0' : r.storm > 0 ? '#ff9a3d' : g.lightShow > 0 ? '#ffdd33' : null;
    if (!color) return;
    const pts = g.table.walls[0]!.points;
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = rgba(color, 0.35 + 0.25 * Math.sin(g.t * 8));
    ctx.lineWidth = 6;
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();
    ctx.globalCompositeOperation = 'source-over';
  }

  private drawHeader(ctx: CanvasRenderingContext2D, g: Game, rs: number) {
    g.dmd.draw(ctx, 70, 14, 360, 74, rs, g.dmdIdle(), g.t);
    // ball-in-play lights under the display
    if (g.state === 'play' || g.state === 'tally')
      for (let k = 0; k < 3; k++) {
        const on = k < g.rules.ball;
        ctx.fillStyle = on ? '#ff8a1e' : '#3a2410';
        ctx.beginPath();
        ctx.arc(CX - 10 + k * 10 + 17, 92, 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
  }

  private drawAttract(ctx: CanvasRenderingContext2D, g: Game) {
    const y = 772;
    ctx.globalAlpha = 0.5 + 0.5 * Math.sin(g.t * 4);
    ctx.font = `900 15px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(0,0,0,0.8)';
    const msg = g.touch ? 'TAP TO START' : 'PRESS ENTER';
    ctx.strokeText(msg, CX, y);
    ctx.fillStyle = '#ffdd33';
    ctx.fillText(msg, CX, y);
    ctx.globalAlpha = 1;
  }

  private drawPaused(ctx: CanvasRenderingContext2D, g: Game) {
    ctx.fillStyle = 'rgba(4,3,14,0.6)';
    ctx.fillRect(0, HEADER, W, H - HEADER);
    ctx.font = `900 32px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.fillText('PAUSED', CX, 460);
    ctx.font = `700 12px ${FONT}`;
    ctx.fillStyle = '#8fa3c8';
    ctx.fillText(g.touch ? 'TAP TO RESUME' : 'PRESS P TO RESUME', CX, 500);
  }
}
