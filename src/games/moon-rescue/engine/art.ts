/**
 * All the artwork, drawn in code: the sky, the moon's surface, rocks, the mothership, the lander,
 * astronauts and aliens. Static things are painted once into offscreen canvases at screen
 * resolution; moving things are drawn each frame.
 */
import { H, LANDER, SHIP, W } from './constants';
import { drawGlow, rgba } from './fx';
import { rng, type Pad, type Terrain } from './rules';

function canvas(w: number, h: number, scale: number) {
  const c = document.createElement('canvas');
  c.width = Math.ceil(w * scale);
  c.height = Math.ceil(h * scale);
  const g = c.getContext('2d')!;
  g.scale(scale, scale);
  return { c, g };
}

/* ------------------------------------------------------------------ sky */

/** Deep space: stars, a faint galaxy band, and the Earth hanging over the moon. */
export function paintSky(scale: number) {
  const { c, g } = canvas(W, H, scale);
  const r = rng(7);
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#02030b');
  bg.addColorStop(0.6, '#070920');
  bg.addColorStop(1, '#0d0c24');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  // galaxy band, diagonally
  g.save();
  g.translate(W / 2, H * 0.42);
  g.rotate(-0.5);
  const band = g.createLinearGradient(0, -70, 0, 70);
  band.addColorStop(0, 'rgba(90,70,160,0)');
  band.addColorStop(0.5, 'rgba(90,70,160,0.16)');
  band.addColorStop(1, 'rgba(90,70,160,0)');
  g.fillStyle = band;
  g.fillRect(-500, -70, 1000, 140);
  for (let i = 0; i < 260; i++) {
    g.fillStyle = `rgba(210,200,255,${0.1 + r() * 0.3})`;
    g.fillRect((r() - 0.5) * 900, (r() + r() + r() - 1.5) * 50, 1, 1);
  }
  g.restore();
  for (let i = 0; i < 240; i++) {
    const s = r();
    g.fillStyle = `rgba(255,255,255,${0.2 + s * 0.6})`;
    const z = s > 0.93 ? 2 : s > 0.6 ? 1.3 : 0.8;
    g.fillRect(r() * W, r() * H, z, z);
  }
  // the Earth, half lit
  const ex = 392;
  const ey = 250;
  const er = 34;
  drawGlow(g, '#4fa8ff', ex, ey, er * 1.8, 0.35);
  const ocean = g.createRadialGradient(ex - 12, ey - 10, 4, ex, ey, er);
  ocean.addColorStop(0, '#5bb4ff');
  ocean.addColorStop(1, '#1a4fa8');
  g.fillStyle = ocean;
  g.beginPath();
  g.arc(ex, ey, er, 0, Math.PI * 2);
  g.fill();
  g.save();
  g.clip();
  g.fillStyle = '#4f9a54';
  for (const [x, y, rx, ry, a] of [[-14, -8, 12, 8, 0.4], [6, 10, 10, 14, -0.3], [18, -16, 8, 5, 0.2], [-6, 18, 6, 4, 0]] as const) {
    g.beginPath();
    g.ellipse(ex + x, ey + y, rx, ry, a, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = 'rgba(255,255,255,0.7)';
  for (let i = 0; i < 9; i++) {
    g.beginPath();
    g.ellipse(ex + (r() - 0.5) * 60, ey + (r() - 0.5) * 60, 8 + r() * 10, 2 + r() * 2, r() - 0.5, 0, Math.PI * 2);
    g.fill();
  }
  // night side
  const night = g.createLinearGradient(ex - er, ey - er, ex + er, ey + er);
  night.addColorStop(0.45, 'rgba(2,3,11,0)');
  night.addColorStop(0.75, 'rgba(2,3,11,0.85)');
  g.fillStyle = night;
  g.fillRect(ex - er, ey - er, er * 2, er * 2);
  g.restore();
  // far-off lunar ridges behind the playable ground
  for (const [base, col, amp] of [[560, '#15142c', 30], [590, '#1c1a36', 22]] as const) {
    g.fillStyle = col;
    g.beginPath();
    g.moveTo(0, H);
    for (let x = 0; x <= W; x += 12) g.lineTo(x, base + Math.sin(x * 0.013 + base) * amp + Math.sin(x * 0.041) * amp * 0.4);
    g.lineTo(W, H);
    g.fill();
  }
  return c;
}

/* ------------------------------------------------------------------ ground */

/** The moon's surface for this wave: grey regolith, craters and boulders (pads are drawn live). */
export function paintTerrain(t: Terrain, scale: number, seed: number) {
  const { c, g } = canvas(W, H, scale);
  const r = rng(seed * 13 + 5);
  const outline = () => {
    g.beginPath();
    g.moveTo(0, H);
    t.points.forEach(([x, y]) => g.lineTo(x, y));
    g.lineTo(W, H);
    g.closePath();
  };
  outline();
  const fill = g.createLinearGradient(0, 560, 0, H);
  fill.addColorStop(0, '#6e6a80');
  fill.addColorStop(0.35, '#4a4760');
  fill.addColorStop(1, '#25233a');
  g.fillStyle = fill;
  g.fill();
  g.save();
  outline();
  g.clip();
  // speckle
  for (let i = 0; i < 900; i++) {
    const x = r() * W;
    const y = 570 + r() * 150;
    g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.12)';
    g.fillRect(x, y, 1 + r() * 2, 1);
  }
  // craters: dark bowl, lit lower rim
  for (let i = 0; i < 16; i++) {
    const x = r() * W;
    const y = 640 + r() * 70;
    const rad = 4 + r() * 14;
    g.fillStyle = 'rgba(15,12,30,0.45)';
    g.beginPath();
    g.ellipse(x, y, rad, rad * 0.4, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(220,215,240,0.18)';
    g.lineWidth = 1;
    g.beginPath();
    g.ellipse(x, y + 0.6, rad, rad * 0.4, 0, 0.1, Math.PI - 0.1);
    g.stroke();
  }
  g.restore();
  // sunlit edge along the top of the ground
  g.strokeStyle = 'rgba(225,222,245,0.55)';
  g.lineWidth = 1.5;
  g.beginPath();
  t.points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.stroke();
  // boulders on the slopes
  for (let i = 0; i < 18; i++) {
    const x = r() * W;
    if (t.pads.some((p) => x > p.x0 - 12 && x < p.x1 + 12)) continue;
    let y = 0;
    for (let k = 1; k < t.points.length; k++) {
      const [x1, y1] = t.points[k]!;
      if (x <= x1) {
        const [x0, y0] = t.points[k - 1]!;
        y = y0 + ((x - x0) / Math.max(1, x1 - x0)) * (y1 - y0);
        break;
      }
    }
    const s = 2 + r() * 4;
    g.fillStyle = '#58546c';
    g.beginPath();
    g.ellipse(x, y - s * 0.5, s, s * 0.7, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(230,225,255,0.25)';
    g.beginPath();
    g.ellipse(x - s * 0.3, y - s * 0.8, s * 0.45, s * 0.3, 0, 0, Math.PI * 2);
    g.fill();
  }
  return c;
}

/** A landing pad: a metal deck with edge lights; a beacon pulses while astronauts are waiting. */
export function drawPad(g: CanvasRenderingContext2D, p: Pad, t: number, target: boolean) {
  const w = p.x1 - p.x0;
  g.fillStyle = '#3a3c4e';
  g.fillRect(p.x0, p.y, w, 5);
  g.fillStyle = '#8d90a8';
  g.fillRect(p.x0, p.y - 1, w, 2);
  g.fillStyle = 'rgba(255,200,60,0.55)';
  for (let x = p.x0 + 3; x < p.x1 - 4; x += 10) {
    g.beginPath();
    g.moveTo(x, p.y + 5);
    g.lineTo(x + 4, p.y + 1);
    g.lineTo(x + 7, p.y + 1);
    g.lineTo(x + 3, p.y + 5);
    g.fill();
  }
  // struts down into the ground
  g.fillStyle = '#2a2b3a';
  g.fillRect(p.x0 + 4, p.y + 5, 3, 14);
  g.fillRect(p.x1 - 7, p.y + 5, 3, 14);
  const on = p.waiting > 0 && Math.sin(t * 6) > 0;
  for (const x of [p.x0 + 1, p.x1 - 1]) {
    g.fillStyle = on ? '#7cff6b' : p.waiting > 0 ? '#2f6a2a' : '#4a4a5a';
    g.fillRect(x - 1.5, p.y - 3, 3, 3);
    if (on) drawGlow(g, '#7cff6b', x, p.y - 2, 9, 0.6);
  }
  if (p.waiting > 0) {
    // beacon light beam up from the pad, gentle
    const cx = (p.x0 + p.x1) / 2;
    const a = (target ? 0.1 : 0.05) * (0.7 + 0.3 * Math.sin(t * 3));
    const beam = g.createLinearGradient(0, p.y - 110, 0, p.y);
    beam.addColorStop(0, 'rgba(124,255,107,0)');
    beam.addColorStop(1, `rgba(124,255,107,${a})`);
    g.fillStyle = beam;
    g.beginPath();
    g.moveTo(cx - 6, p.y);
    g.lineTo(cx + 6, p.y);
    g.lineTo(cx + 18, p.y - 110);
    g.lineTo(cx - 18, p.y - 110);
    g.fill();
  }
}

/* ------------------------------------------------------------------ rocks */

const ROCK_R = 22;
/** Several lumpy rocks, shaded and cratered, each a sprite of radius ROCK_R. */
export function paintRocks(scale: number, n = 6) {
  const out: HTMLCanvasElement[] = [];
  for (let v = 0; v < n; v++) {
    const r = rng(101 + v * 17);
    const size = ROCK_R * 2 + 4;
    const { c, g } = canvas(size, size, scale);
    g.translate(size / 2, size / 2);
    const pts: [number, number][] = [];
    const k = 9 + Math.floor(r() * 4);
    for (let i = 0; i < k; i++) {
      const a = (i / k) * Math.PI * 2;
      const d = ROCK_R * (0.72 + r() * 0.28);
      pts.push([Math.cos(a) * d, Math.sin(a) * d]);
    }
    const path = () => {
      g.beginPath();
      pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.closePath();
    };
    path();
    const hue = [[124, 112, 104], [106, 100, 120], [130, 118, 98], [96, 92, 110]][v % 4]!;
    const shade = g.createRadialGradient(-7, -8, 2, 0, 0, ROCK_R);
    shade.addColorStop(0, `rgb(${hue[0] + 70},${hue[1] + 66},${hue[2] + 62})`);
    shade.addColorStop(0.55, `rgb(${hue[0]},${hue[1]},${hue[2]})`);
    shade.addColorStop(1, `rgb(${hue[0] * 0.35},${hue[1] * 0.35},${hue[2] * 0.4})`);
    g.fillStyle = shade;
    g.fill();
    g.save();
    path();
    g.clip();
    for (let i = 0; i < 5; i++) {
      const x = (r() - 0.5) * ROCK_R * 1.2;
      const y = (r() - 0.5) * ROCK_R * 1.2;
      const cr = 2 + r() * 4.5;
      g.fillStyle = 'rgba(20,16,26,0.4)';
      g.beginPath();
      g.arc(x, y, cr, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = 'rgba(255,245,230,0.22)';
      g.lineWidth = 1;
      g.beginPath();
      g.arc(x + 0.4, y + 0.4, cr, 0.3, 2.2);
      g.stroke();
    }
    g.restore();
    path();
    g.strokeStyle = 'rgba(0,0,0,0.4)';
    g.lineWidth = 1;
    g.stroke();
    out.push(c);
  }
  return out;
}

export function drawRock(g: CanvasRenderingContext2D, sprites: HTMLCanvasElement[], variant: number, x: number, y: number, r: number, rot: number, alpha = 1) {
  const s = sprites[variant % sprites.length]!;
  const size = (ROCK_R * 2 + 4) * (r / ROCK_R);
  g.save();
  g.globalAlpha = alpha;
  g.translate(x, y);
  g.rotate(rot);
  g.drawImage(s, -size / 2, -size / 2, size, size);
  g.restore();
}

/* ------------------------------------------------------------------ the mothership */

/** The rescue carrier: a broad hull with a docking bay underneath. `aligned` turns the bay guides green. */
export function drawMothership(g: CanvasRenderingContext2D, x: number, t: number, aligned: boolean, beam: number) {
  const y = SHIP.y;
  const hw = SHIP.halfW;
  // engine glow at each end
  for (const s of [-1, 1]) {
    drawGlow(g, '#ff9a3d', x + s * (hw + 6), y + 2, 16 + Math.sin(t * 20 + s) * 2, 0.55);
  }
  // upper superstructure
  g.fillStyle = '#2b2f48';
  g.beginPath();
  g.moveTo(x - 46, SHIP.top + 6);
  g.lineTo(x - 30, SHIP.top - 8);
  g.lineTo(x + 30, SHIP.top - 8);
  g.lineTo(x + 46, SHIP.top + 6);
  g.closePath();
  g.fill();
  g.fillStyle = 'rgba(95,243,240,0.55)';
  for (let i = -3; i <= 3; i++) g.fillRect(x + i * 9 - 2.5, SHIP.top - 3, 5, 3);
  // main hull
  const hull = g.createLinearGradient(0, SHIP.top, 0, SHIP.bottom);
  hull.addColorStop(0, '#a6abc4');
  hull.addColorStop(0.45, '#6a6f8c');
  hull.addColorStop(1, '#353950');
  g.fillStyle = hull;
  g.beginPath();
  g.moveTo(x - hw - 8, y + 4);
  g.lineTo(x - hw + 10, SHIP.top + 4);
  g.lineTo(x + hw - 10, SHIP.top + 4);
  g.lineTo(x + hw + 8, y + 4);
  g.lineTo(x + hw - 4, SHIP.bottom);
  g.lineTo(x + SHIP.bayW / 2 + 6, SHIP.bottom);
  g.lineTo(x + SHIP.bayW / 2, SHIP.bottom - 10);
  g.lineTo(x - SHIP.bayW / 2, SHIP.bottom - 10);
  g.lineTo(x - SHIP.bayW / 2 - 6, SHIP.bottom);
  g.lineTo(x - hw + 4, SHIP.bottom);
  g.closePath();
  g.fill();
  g.strokeStyle = 'rgba(20,22,40,0.8)';
  g.lineWidth = 1;
  g.stroke();
  // panel lines
  g.strokeStyle = 'rgba(30,32,55,0.55)';
  for (const dx of [-62, -40, 40, 62]) {
    g.beginPath();
    g.moveTo(x + dx, SHIP.top + 6);
    g.lineTo(x + dx * 1.04, SHIP.bottom - 2);
    g.stroke();
  }
  g.fillStyle = 'rgba(255,255,255,0.18)';
  g.fillRect(x - hw + 12, SHIP.top + 6, (hw - 12) * 2, 2);
  // stripe and name lights
  g.fillStyle = '#ff9a3d';
  g.fillRect(x - hw + 2, y + 6, 30, 3);
  g.fillRect(x + hw - 32, y + 6, 30, 3);
  // bay interior
  g.fillStyle = '#0b0c18';
  g.fillRect(x - SHIP.bayW / 2 + 2, SHIP.bottom - 9, SHIP.bayW - 4, 9);
  // bay guide lights
  const gc = aligned ? '#7cff6b' : '#ff5a5a';
  for (const s of [-1, 1]) {
    const lx = x + s * (SHIP.bayW / 2 + 3);
    g.fillStyle = gc;
    g.fillRect(lx - 2, SHIP.bottom - 3, 4, 3);
    drawGlow(g, gc, lx, SHIP.bottom - 1, 8, 0.5 + 0.3 * Math.sin(t * 8));
  }
  // blinking running lights
  const blink = (Math.floor(t * 2) % 2) === 0;
  g.fillStyle = blink ? '#ff4040' : '#5a1a1a';
  g.fillRect(x - hw - 7, y + 2, 3, 3);
  g.fillStyle = blink ? '#5a1a1a' : '#40ff60';
  g.fillRect(x + hw + 4, y + 2, 3, 3);
  // tractor beam while docking
  if (beam > 0) {
    const grad = g.createLinearGradient(0, SHIP.bottom, 0, SHIP.bottom + 60);
    grad.addColorStop(0, `rgba(124,255,200,${0.32 * beam})`);
    grad.addColorStop(1, 'rgba(124,255,200,0)');
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(x - 16, SHIP.bottom);
    g.lineTo(x + 16, SHIP.bottom);
    g.lineTo(x + 26, SHIP.bottom + 60);
    g.lineTo(x - 26, SHIP.bottom + 60);
    g.fill();
    g.strokeStyle = `rgba(160,255,220,${0.35 * beam})`;
    for (let i = 0; i < 3; i++) {
      const yy = SHIP.bottom + ((t * 60 + i * 20) % 60);
      const w = 16 + (yy - SHIP.bottom) / 6;
      g.beginPath();
      g.moveTo(x - w, yy);
      g.lineTo(x + w, yy);
      g.stroke();
    }
  }
}

/* ------------------------------------------------------------------ the lander */

export interface LanderLook {
  /** Main engine, 0..1. */
  thrust: number;
  /** Steering, -1..1 (side jets fire on the opposite side). */
  steer: number;
  /** Diving: small jets fire upwards. */
  dive: number;
  /** Legs out, 0..1. */
  legs: number;
  carrying: boolean;
  /** Blink while invulnerable. */
  alpha: number;
}

export function drawLander(g: CanvasRenderingContext2D, x: number, y: number, look: LanderLook, t: number) {
  g.save();
  g.globalAlpha = look.alpha;
  g.translate(x, y);
  // engine flame
  if (look.thrust > 0.02) {
    const len = 10 + look.thrust * 16 + Math.random() * 5;
    const fl = g.createLinearGradient(0, 6, 0, 6 + len);
    fl.addColorStop(0, 'rgba(255,255,230,0.95)');
    fl.addColorStop(0.3, 'rgba(255,190,80,0.85)');
    fl.addColorStop(1, 'rgba(255,80,40,0)');
    g.fillStyle = fl;
    g.beginPath();
    g.moveTo(-4.5, 6);
    g.quadraticCurveTo(0, 6 + len * 1.1, 4.5, 6);
    g.fill();
    drawGlow(g, '#ff9a3d', 0, 10, 10 + look.thrust * 6, 0.45);
  }
  // side jets
  if (Math.abs(look.steer) > 0.1) {
    const s = -Math.sign(look.steer);
    g.fillStyle = 'rgba(200,230,255,0.75)';
    g.beginPath();
    g.moveTo(s * 11, -2);
    g.lineTo(s * (17 + Math.random() * 4), -4);
    g.lineTo(s * (17 + Math.random() * 4), 0);
    g.fill();
  }
  // dive jets, on the cabin's shoulders
  if (look.dive > 0) {
    g.fillStyle = 'rgba(200,230,255,0.7)';
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(s * 7 - 1.5, -8);
      g.lineTo(s * 8, -14 - Math.random() * 4);
      g.lineTo(s * 7 + 1.5, -8);
      g.fill();
    }
  }
  // legs
  const legOut = 4 + look.legs * 6;
  const legDown = 4 + look.legs * 8;
  g.strokeStyle = '#b8bccf';
  g.lineWidth = 1.6;
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(s * 6, 3);
    g.lineTo(s * legOut, legDown);
    g.stroke();
    g.fillStyle = '#d8dbe8';
    g.fillRect(s * legOut - 2.5, legDown - 0.5, 5, 1.6);
  }
  // descent stage
  g.fillStyle = '#c9a24a';
  g.beginPath();
  g.moveTo(-10, -1);
  g.lineTo(10, -1);
  g.lineTo(8, 5);
  g.lineTo(-8, 5);
  g.closePath();
  g.fill();
  g.fillStyle = 'rgba(0,0,0,0.25)';
  g.fillRect(-8, 3, 16, 2);
  g.fillStyle = '#4a4e62';
  g.fillRect(-3, 5, 6, 2.5);
  // cabin
  const cab = g.createLinearGradient(-9, -10, 9, 0);
  cab.addColorStop(0, '#f0f2fa');
  cab.addColorStop(1, '#8a8fa8');
  g.fillStyle = cab;
  g.beginPath();
  g.moveTo(-8, -1);
  g.lineTo(-9, -6);
  g.lineTo(-5, -LANDER.top);
  g.lineTo(5, -LANDER.top);
  g.lineTo(9, -6);
  g.lineTo(8, -1);
  g.closePath();
  g.fill();
  // window, with the rescued astronaut's helmet in it
  g.fillStyle = '#163a5a';
  g.fillRect(-4, -8, 8, 4.5);
  if (look.carrying) {
    g.fillStyle = '#f2f2f2';
    g.beginPath();
    g.arc(0, -5, 2.4, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#ffb347';
    g.fillRect(-1.6, -6, 3.2, 1.6);
  }
  g.fillStyle = 'rgba(95,243,240,0.55)';
  g.fillRect(-4, -8, 8, 1.2);
  // antenna light
  g.fillStyle = Math.sin(t * 7) > 0 ? '#ff5a5a' : '#6a2a2a';
  g.fillRect(-0.7, -LANDER.top - 3, 1.4, 3);
  g.restore();
}

/* ------------------------------------------------------------------ astronauts */

/** A little spacesuited astronaut. `pose`: 0 standing, 1 waving, 2 running. */
export function drawAstronaut(g: CanvasRenderingContext2D, x: number, y: number, pose: number, t: number, facing = 1) {
  g.save();
  g.translate(x, y);
  g.scale(facing, 1);
  const run = pose === 2 ? Math.sin(t * 18) : 0;
  // legs
  g.strokeStyle = '#e8e8f0';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(-1, -4);
  g.lineTo(-1.5 - run * 2, 0);
  g.moveTo(1, -4);
  g.lineTo(1.5 + run * 2, 0);
  g.stroke();
  // body + backpack
  g.fillStyle = '#9aa0b8';
  g.fillRect(-3.6, -9.5, 2, 5);
  g.fillStyle = '#f4f4fa';
  g.fillRect(-2.2, -10, 4.4, 6.5);
  // arms
  g.beginPath();
  if (pose === 1) {
    const wave = Math.sin(t * 9) * 0.6;
    g.moveTo(1.8, -8.5);
    g.lineTo(4 + wave, -13);
    g.moveTo(-1.8, -8.5);
    g.lineTo(-3, -5);
  } else {
    g.moveTo(1.8, -8.5);
    g.lineTo(3 - run * 2, -5);
    g.moveTo(-1.8, -8.5);
    g.lineTo(-3 + run * 2, -5);
  }
  g.stroke();
  // helmet with a gold visor
  g.fillStyle = '#f4f4fa';
  g.beginPath();
  g.arc(0, -12.5, 3, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#ffb347';
  g.fillRect(0, -13.6, 2.6, 2);
  g.restore();
}

/* ------------------------------------------------------------------ aliens */

export const ALIEN_COLORS = ['#ff4fd8', '#7cff6b', '#5ff3f0'] as const;

/**
 * The three alien kinds the rocks hatch into:
 * 0 a saucer (drops shots straight down), 1 a clawed stalker (aims at you), 2 a drifting jelly (dives).
 */
export function drawAlien(g: CanvasRenderingContext2D, kind: number, x: number, y: number, r: number, t: number, alpha = 1) {
  const col = ALIEN_COLORS[kind]!;
  g.save();
  g.globalAlpha = alpha;
  g.translate(x, y);
  const s = r / 13;
  g.scale(s, s);
  drawGlow(g, col, 0, 0, 22, 0.28);
  if (kind === 0) {
    g.fillStyle = '#3a2a55';
    g.beginPath();
    g.ellipse(0, 2, 15, 5, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = col;
    g.beginPath();
    g.ellipse(0, 1, 15, 3.5, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(200,240,255,0.85)';
    g.beginPath();
    g.ellipse(0, -2, 7, 6, 0, Math.PI, 0);
    g.fill();
    g.fillStyle = '#2a1a3a';
    g.beginPath();
    g.arc(0, -3, 2, 0, Math.PI * 2);
    g.fill();
    for (let i = 0; i < 5; i++) {
      const a = t * 4 + (i / 5) * Math.PI * 2;
      const lx = Math.cos(a) * 12;
      if (Math.sin(a) < 0) continue;
      g.fillStyle = '#ffffff';
      g.fillRect(lx - 1, 2, 2, 2);
    }
  } else if (kind === 1) {
    const pinch = Math.sin(t * 6) * 0.25;
    g.strokeStyle = col;
    g.lineWidth = 2.4;
    for (const sd of [-1, 1]) {
      g.beginPath();
      g.moveTo(sd * 6, 0);
      g.quadraticCurveTo(sd * 15, -2, sd * (12 - pinch * 6), 9);
      g.stroke();
      g.beginPath();
      g.moveTo(sd * 5, 4);
      g.lineTo(sd * 9, 10);
      g.stroke();
    }
    g.fillStyle = '#244a26';
    g.beginPath();
    g.ellipse(0, 0, 8, 7, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = col;
    g.beginPath();
    g.ellipse(0, -1, 7, 5.5, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#ffffff';
    g.fillRect(-4, -3, 3, 3);
    g.fillRect(1, -3, 3, 3);
    g.fillStyle = '#102010';
    g.fillRect(-3, -2, 1.6, 1.6);
    g.fillRect(2, -2, 1.6, 1.6);
  } else {
    g.strokeStyle = rgba(col, 0.8);
    g.lineWidth = 1.6;
    for (let i = -2; i <= 2; i++) {
      g.beginPath();
      g.moveTo(i * 3, 3);
      for (let k = 1; k <= 4; k++) g.lineTo(i * 3 + Math.sin(t * 7 + k + i) * 2, 3 + k * 3);
      g.stroke();
    }
    const body = g.createRadialGradient(-3, -4, 1, 0, 0, 11);
    body.addColorStop(0, '#ffffff');
    body.addColorStop(0.4, col);
    body.addColorStop(1, '#104050');
    g.fillStyle = body;
    g.beginPath();
    g.arc(0, 0, 10, Math.PI, 0);
    g.quadraticCurveTo(10, 5, 0, 4);
    g.quadraticCurveTo(-10, 5, -10, 0);
    g.fill();
    g.fillStyle = '#0a2a30';
    g.beginPath();
    g.arc(-3.5, -1, 1.8, 0, Math.PI * 2);
    g.arc(3.5, -1, 1.8, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}
