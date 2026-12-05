/**
 * Painted artwork: the playfield surface (a texture on the 3D table) and the backbox header.
 * Everything raised (walls, bumpers, targets, ramps…) is real 3D geometry, built in scene3d.ts.
 */
import { H, HEADER, W } from './constants';
import { drawGlow, rgba } from './fx';
import { CX, type Insert, type Table } from './table';

const FONT = "'Orbitron', sans-serif";
/** The painted playfield covers the table from the header down. */
export const ART_TOP = HEADER;
export const ART_H = H - HEADER;

function seeded(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

function label(g: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color: string, rot = 0) {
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

export function starPath(g: CanvasRenderingContext2D | Path2D, x: number, y: number, r: number) {
  for (let k = 0; k < 10; k++) {
    const rr = k % 2 ? r * 0.42 : r;
    const a = (k / 10) * Math.PI * 2 - Math.PI / 2;
    if (k) g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    else g.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  g.closePath();
}

/** Arrow outline, pointing up, centred on 0,0. */
export const ARROW: [number, number][] = [
  [0, -14],
  [11, 4],
  [4, 4],
  [4, 13],
  [-4, 13],
  [-4, 4],
  [-11, 4],
];

/** An unlit insert: a tinted lens with its label (the 3D scene lights it up). */
function insert(g: CanvasRenderingContext2D, ins: Insert) {
  g.save();
  g.translate(ins.x, ins.y);
  g.rotate(ins.rot ?? 0);
  g.beginPath();
  if (ins.shape === 'circle') g.arc(0, 0, ins.r, 0, Math.PI * 2);
  else if (ins.shape === 'star') starPath(g, 0, 0, ins.r);
  else ARROW.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
  g.fillStyle = rgba(ins.color, 0.16);
  g.fill();
  g.strokeStyle = rgba(ins.color, 0.6);
  g.lineWidth = 1.2;
  g.stroke();
  g.restore();
  if (ins.label) {
    g.font = `900 ${ins.r * 0.85}px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = rgba(ins.color, 0.85);
    g.fillText(ins.label, ins.x, ins.y + 0.5);
  }
}

/** The playfield surface: table y from ART_TOP down to H, at `res` pixels per unit. */
export function paintPlayfield(T: Table, res: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.ceil(W * res);
  c.height = Math.ceil(ART_H * res);
  const g = c.getContext('2d')!;
  g.scale(res, res);
  g.translate(0, -ART_TOP);
  const r = seeded(42);

  // the cabinet floor outside the playfield
  g.fillStyle = '#07051a';
  g.fillRect(0, ART_TOP, W, ART_H);

  // the playfield, clipped to the outer wall
  g.save();
  g.beginPath();
  const outer = T.walls[0]!.points;
  outer.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
  g.clip();
  const bg = g.createLinearGradient(0, ART_TOP, 0, H);
  bg.addColorStop(0, '#0d0a34');
  bg.addColorStop(0.5, '#120c3e');
  bg.addColorStop(1, '#0a0824');
  g.fillStyle = bg;
  g.fillRect(0, ART_TOP, W, ART_H);
  const nebula = (x: number, y: number, rad: number, color: string, a: number) => {
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, rgba(color, a));
    gr.addColorStop(1, rgba(color, 0));
    g.fillStyle = gr;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  };
  nebula(120, 300, 260, '#7a2aaa', 0.5);
  nebula(380, 560, 280, '#2a4aaa', 0.45);
  nebula(200, 800, 220, '#aa2a6a', 0.4);
  nebula(330, 220, 160, '#2a8aaa', 0.35);
  for (let i = 0; i < 520; i++) {
    const s = r();
    g.fillStyle = `rgba(255,255,255,${0.25 + s * 0.75})`;
    g.fillRect(r() * W, ART_TOP + r() * ART_H, s * 1.8 + 0.3, s * 1.8 + 0.3);
  }
  // a galaxy swirling around the black hole
  for (let i = 0; i < 1400; i++) {
    const arm = i % 3;
    const t = r() * 3.2;
    const a = t * 1.9 + (arm * Math.PI * 2) / 3 + (r() - 0.5) * 0.45;
    const d = 34 + t * 62 + (r() - 0.5) * 20;
    g.fillStyle = rgba(['#b8a8ff', '#ff6fe0', '#7ff8f5'][arm]!, 0.15 + r() * 0.35);
    const s = 0.6 + r() * 2;
    g.fillRect(T.hole.x + Math.cos(a) * d, T.hole.y + Math.sin(a) * d * 0.9, s, s);
  }
  // star-map grid
  g.strokeStyle = 'rgba(95,243,240,0.1)';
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
  // a big ringed planet down by the flippers
  nebula(110, 905, 100, '#ff9a3d', 0.22);
  const pg = g.createRadialGradient(88, 878, 10, 110, 905, 80);
  pg.addColorStop(0, 'rgba(255,180,100,0.5)');
  pg.addColorStop(1, 'rgba(120,40,60,0.3)');
  g.fillStyle = pg;
  g.beginPath();
  g.arc(110, 905, 70, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = 'rgba(255,210,160,0.35)';
  g.lineWidth = 3;
  g.beginPath();
  g.ellipse(110, 905, 120, 22, -0.25, 0, Math.PI * 2);
  g.stroke();
  // plunger lane
  g.fillStyle = 'rgba(95,243,240,0.07)';
  g.fillRect(446, 392, 34, 548);
  for (let y = 420; y < 900; y += 26) {
    g.fillStyle = 'rgba(95,243,240,0.25)';
    g.beginPath();
    g.moveTo(463, y);
    g.lineTo(471, y + 10);
    g.lineTo(455, y + 10);
    g.closePath();
    g.fill();
  }
  g.restore();

  // ramp entrances: chevrons leading in
  for (const ramp of T.ramps) {
    const cx = (ramp.mouth.x0 + ramp.mouth.x1) / 2;
    for (let k = 0; k < 3; k++) {
      g.strokeStyle = rgba(ramp.color, 0.25 + k * 0.15);
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(cx - 14, ramp.mouth.y + 52 - k * 9);
      g.lineTo(cx, ramp.mouth.y + 42 - k * 9);
      g.lineTo(cx + 14, ramp.mouth.y + 52 - k * 9);
      g.stroke();
    }
    label(g, ramp.name, cx, ramp.mouth.y + 96, 8, rgba(ramp.color, 0.85));
  }

  // constellation figure (dim)
  g.setLineDash([3, 5]);
  g.strokeStyle = 'rgba(255,79,216,0.35)';
  g.lineWidth = 1.2;
  g.beginPath();
  T.constellation.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.stroke();
  g.setLineDash([]);

  for (const ins of T.inserts) insert(g, ins);

  label(g, 'SHOOT AGAIN', CX, 899, 6, 'rgba(95,243,240,0.6)');
  label(g, 'BLACK HOLE', CX, 532, 7, 'rgba(184,168,255,0.85)');
  label(g, 'LOCK', CX - 30, 614, 6, 'rgba(255,79,216,0.8)');
  label(g, 'MISSION', CX + 30, 614, 6, 'rgba(124,255,107,0.8)');
  label(g, 'CONSTELLATION', CX, 684, 6, 'rgba(255,79,216,0.6)');
  label(g, 'MISSIONS', CX, 762, 6, 'rgba(255,221,51,0.6)');
  label(g, 'WARP', 2 * CX - 92, 440, 8, 'rgba(95,243,240,0.75)');
  label(g, 'ORBIT', 92, 585, 6, 'rgba(184,168,255,0.75)');
  label(g, 'ORBIT', 2 * CX - 92, 585, 6, 'rgba(184,168,255,0.75)');
  label(g, 'LAUNCH', 463, 870, 6, 'rgba(95,243,240,0.6)', -Math.PI / 2);
  // black hole socket
  g.fillStyle = '#010006';
  g.beginPath();
  g.arc(T.hole.x, T.hole.y, 30, 0, Math.PI * 2);
  g.fill();
  drawGlow(g, '#9d8cff', T.hole.x, T.hole.y, 50, 0.25);
  return c;
}

/** The backbox above the playfield: frame for the dot-matrix display. */
export function paintHeader(res: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.ceil(W * res);
  c.height = Math.ceil(HEADER * res);
  const g = c.getContext('2d')!;
  g.scale(res, res);
  const hb = g.createLinearGradient(0, 0, 0, HEADER);
  hb.addColorStop(0, '#1a1236');
  hb.addColorStop(1, '#0a0818');
  g.fillStyle = hb;
  g.fillRect(0, 0, W, HEADER);
  g.shadowColor = '#ff4fd8';
  g.shadowBlur = 10;
  g.fillStyle = '#ff4fd8';
  g.fillRect(0, HEADER - 3, W, 2);
  g.shadowBlur = 0;
  g.fillStyle = '#05030a';
  g.strokeStyle = '#5a5070';
  g.lineWidth = 3;
  const rr = (x: number, y: number, w: number, h: number, rad: number) => {
    g.beginPath();
    g.moveTo(x + rad, y);
    g.arcTo(x + w, y, x + w, y + h, rad);
    g.arcTo(x + w, y + h, x, y + h, rad);
    g.arcTo(x, y + h, x, y, rad);
    g.arcTo(x, y, x + w, y, rad);
    g.closePath();
  };
  rr(64, 8, 372, 86, 8);
  g.fill();
  g.stroke();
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
