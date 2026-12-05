/**
 * All the art, drawn with canvas paths and pre-rendered once into sprites (plus an all-white copy
 * of each, flashed for a frame when something is hit). Sprites are drawn centred, pointing up.
 */
const SS = 2; // sprite resolution: 2× the virtual pixel, so they stay crisp on big / high-DPI screens

export interface Sprite {
  img: HTMLCanvasElement;
  white: HTMLCanvasElement;
  w: number;
  h: number;
}

type Ctx = CanvasRenderingContext2D;

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = Math.ceil(w * SS);
  c.height = Math.ceil(h * SS);
  return c;
}

export function makeSprite(w: number, h: number, draw: (c: Ctx) => void): Sprite {
  const img = canvas(w, h);
  const c = img.getContext('2d')!;
  c.scale(SS, SS);
  c.translate(w / 2, h / 2);
  c.lineJoin = 'round';
  draw(c);
  const white = canvas(w, h);
  const wc = white.getContext('2d')!;
  wc.drawImage(img, 0, 0);
  wc.globalCompositeOperation = 'source-atop';
  wc.fillStyle = '#fff';
  wc.fillRect(0, 0, white.width, white.height);
  return { img, white, w, h };
}

/** `flash`: tint white for a hit (a tint, not solid white, so a target under constant fire stays readable). */
export function drawSprite(ctx: Ctx, s: Sprite, x: number, y: number, rot = 0, flash = false, sx = 1, sy = 1) {
  ctx.save();
  ctx.translate(x, y);
  if (rot) ctx.rotate(rot);
  if (sx !== 1 || sy !== 1) ctx.scale(sx, sy);
  ctx.drawImage(s.img, -s.w / 2, -s.h / 2, s.w, s.h);
  if (flash) {
    ctx.globalAlpha = 0.55;
    ctx.drawImage(s.white, -s.w / 2, -s.h / 2, s.w, s.h);
  }
  ctx.restore();
}

// ------------------------------------------------------------------ colour variants

const tints = new WeakMap<Sprite, Map<number, Sprite>>();

/**
 * The sprite with its hue shifted by `deg` degrees (cached), so each wave of enemies can look a
 * little different. Done once per sprite and shift, on the pixels, so drawing stays fast.
 */
export function tinted(s: Sprite, deg: number): Sprite {
  if (!deg) return s;
  let byHue = tints.get(s);
  if (!byHue) tints.set(s, (byHue = new Map()));
  let t = byHue.get(deg);
  if (!t) {
    const img = document.createElement('canvas');
    img.width = s.img.width;
    img.height = s.img.height;
    const c = img.getContext('2d', { willReadFrequently: true })!;
    c.drawImage(s.img, 0, 0);
    const data = c.getImageData(0, 0, img.width, img.height);
    hueRotate(data.data, deg);
    c.putImageData(data, 0, 0);
    t = { img, white: s.white, w: s.w, h: s.h };
    byHue.set(deg, t);
  }
  return t;
}

/** The same matrix as CSS `filter: hue-rotate()`. */
function hueRotate(px: Uint8ClampedArray, deg: number) {
  const a = (deg * Math.PI) / 180;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const m = [
    0.213 + cos * 0.787 - sin * 0.213, 0.715 - cos * 0.715 - sin * 0.715, 0.072 - cos * 0.072 + sin * 0.928,
    0.213 - cos * 0.213 + sin * 0.143, 0.715 + cos * 0.285 + sin * 0.14, 0.072 - cos * 0.072 - sin * 0.283,
    0.213 - cos * 0.213 - sin * 0.787, 0.715 - cos * 0.715 + sin * 0.715, 0.072 + cos * 0.928 + sin * 0.072,
  ];
  for (let i = 0; i < px.length; i += 4) {
    if (!px[i + 3]) continue;
    const r = px[i]!;
    const g = px[i + 1]!;
    const b = px[i + 2]!;
    px[i] = m[0]! * r + m[1]! * g + m[2]! * b;
    px[i + 1] = m[3]! * r + m[4]! * g + m[5]! * b;
    px[i + 2] = m[6]! * r + m[7]! * g + m[8]! * b;
  }
}

export function rgba(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

const glows = new Map<string, HTMLCanvasElement>();
/** A soft round glow in a colour (cached). Draw it with globalCompositeOperation = 'lighter'. */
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

export function drawGlow(ctx: Ctx, color: string, x: number, y: number, r: number, alpha = 1) {
  if (alpha <= 0 || r <= 0) return;
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.drawImage(glowImage(color), x - r, y - r, r * 2, r * 2);
  ctx.globalAlpha = 1;
}

// ------------------------------------------------------------------ shape helpers

function poly(c: Ctx, pts: number[], fill: string | CanvasGradient, stroke?: string, lw = 1) {
  c.beginPath();
  for (let i = 0; i < pts.length; i += 2) (i ? c.lineTo : c.moveTo).call(c, pts[i]!, pts[i + 1]!);
  c.closePath();
  c.fillStyle = fill;
  c.fill();
  if (stroke) {
    c.strokeStyle = stroke;
    c.lineWidth = lw;
    c.stroke();
  }
}
/** Mirror a right-hand half outline (x ≥ 0) into a full symmetric polygon. */
function sym(half: number[]) {
  const out = [...half];
  for (let i = half.length - 2; i >= 0; i -= 2) if (half[i] !== 0) out.push(-half[i]!, half[i + 1]!);
  return out;
}
function circle(c: Ctx, x: number, y: number, r: number, fill: string | CanvasGradient, stroke?: string, lw = 1) {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fillStyle = fill;
  c.fill();
  if (stroke) {
    c.strokeStyle = stroke;
    c.lineWidth = lw;
    c.stroke();
  }
}
function hgrad(c: Ctx, w: number, stops: string[]) {
  const g = c.createLinearGradient(-w / 2, 0, w / 2, 0);
  stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s));
  return g;
}
function radial(c: Ctx, x: number, y: number, r: number, inner: string, outer: string) {
  const g = c.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
  g.addColorStop(0, inner);
  g.addColorStop(1, outer);
  return g;
}

// ------------------------------------------------------------------ the sprites

function buildPlayer() {
  return makeSprite(48, 54, (c) => {
    // swept wings
    poly(c, sym([0, -4, 22, 14, 21, 20, 8, 16, 0, 16]), hgrad(c, 44, ['#24345e', '#4f6aa8', '#24345e']), '#9fc4ff', 1);
    poly(c, [17, 12, 21, 14, 21, 20, 17, 18], '#ff4fd8');
    poly(c, [-17, 12, -21, 14, -21, 20, -17, 18], '#ff4fd8');
    // fuselage
    poly(c, sym([0, -26, 6, -12, 7, 14, 4, 22, 0, 22]), hgrad(c, 14, ['#7f93bf', '#f2f7ff', '#7f93bf']), '#ffffff', 0.8);
    // intakes / engines
    c.fillStyle = '#1a2240';
    c.fillRect(-9, 12, 4, 10);
    c.fillRect(5, 12, 4, 10);
    // cockpit
    c.beginPath();
    c.ellipse(0, -7, 3.2, 8, 0, 0, Math.PI * 2);
    c.fillStyle = radial(c, 0, -9, 8, '#d8ffff', '#1aa6c8');
    c.fill();
    // teal trim
    c.strokeStyle = '#5ff3f0';
    c.lineWidth = 1.2;
    c.beginPath();
    c.moveTo(-6, 4);
    c.lineTo(-18, 13);
    c.moveTo(6, 4);
    c.lineTo(18, 13);
    c.stroke();
  });
}

function buildDart() {
  return makeSprite(28, 28, (c) => {
    poly(c, sym([0, 13, 12, -9, 5, -12, 0, -5]), hgrad(c, 24, ['#7a1640', '#ff4f7a', '#7a1640']), '#ffb0c8', 1);
    circle(c, 0, -1, 3.2, radial(c, 0, -1, 3.2, '#fff', '#ffcc55'));
  });
}

function buildSwooper() {
  return makeSprite(34, 30, (c) => {
    poly(c, sym([0, 12, 16, -1, 15, -9, 9, -12, 4, -5, 0, -8]), hgrad(c, 32, ['#3b1a7a', '#a46bff', '#3b1a7a']), '#e0c8ff', 1);
    circle(c, 0, 1, 4, radial(c, 0, 1, 4, '#fff', '#ffdd33'));
    circle(c, -10, -5, 1.6, '#5ff3f0');
    circle(c, 10, -5, 1.6, '#5ff3f0');
  });
}

function buildGunship() {
  return makeSprite(70, 60, (c) => {
    // side pods
    for (const s of [-1, 1]) {
      poly(c, [s * 20, -16, s * 33, -12, s * 34, 18, s * 22, 24], hgrad(c, 70, ['#28402e', '#5c8a5e', '#28402e']), '#b8e6b0', 1);
      c.fillStyle = '#16241a';
      c.fillRect(s * 28 - 2.5, 16, 5, 10);
    }
    // hull
    poly(c, sym([0, 28, 14, 20, 20, -6, 14, -24, 0, -27]), hgrad(c, 40, ['#33503a', '#8fc48a', '#33503a']), '#e0ffd8', 1.2);
    c.fillStyle = '#1b2a1e';
    c.fillRect(-9, -14, 18, 20);
    for (let i = 0; i < 4; i++) {
      c.fillStyle = i % 2 ? '#ffdd33' : '#1b2a1e';
      c.fillRect(-9, -14 + i * 5, 18, 2);
    }
    circle(c, 0, 14, 5, radial(c, 0, 14, 5, '#fff', '#ff5a5a'));
  });
}

function buildMine() {
  return makeSprite(30, 30, (c) => {
    c.fillStyle = '#8a95a8';
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      c.save();
      c.rotate(a);
      poly(c, [-2.5, -9, 0, -14, 2.5, -9], '#c8d2e6');
      c.restore();
    }
    circle(c, 0, 0, 9.5, radial(c, 0, 0, 9.5, '#c8d2e6', '#3a4256'), '#e8eefc', 1);
    circle(c, 0, 0, 4, radial(c, 0, 0, 4, '#fff', '#ff3a3a'));
  });
}

function buildCarrier() {
  return makeSprite(60, 40, (c) => {
    poly(c, sym([0, -16, 22, -14, 28, -4, 28, 6, 20, 16, 0, 18]), hgrad(c, 56, ['#5a3a12', '#e0a040', '#5a3a12']), '#ffe0a8', 1.2);
    // cargo pod
    c.fillStyle = '#2a1c0a';
    c.fillRect(-13, -9, 26, 18);
    for (let i = 0; i < 6; i++) {
      c.fillStyle = i % 2 ? '#ffdd33' : '#2a1c0a';
      c.fillRect(-13 + i * 4.4, -9, 2.2, 18);
    }
    circle(c, -22, 0, 3, '#5ff3f0');
    circle(c, 22, 0, 3, '#5ff3f0');
  });
}

function buildEnemyMissile() {
  return makeSprite(12, 26, (c) => {
    poly(c, sym([0, -12, 3, -6, 3, 8, 6, 12, 0, 10]), hgrad(c, 8, ['#802020', '#ff7070', '#802020']), '#ffd0d0', 0.8);
    circle(c, 0, -8, 1.5, '#fff');
  });
}

function buildTurretBase() {
  return makeSprite(32, 32, (c) => {
    const pts: number[] = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      pts.push(Math.cos(a) * 14, Math.sin(a) * 14);
    }
    poly(c, pts, radial(c, 0, 0, 16, '#8c98b0', '#2c3446'), '#c8d4ee', 1);
    circle(c, 0, 0, 8, radial(c, 0, 0, 8, '#5a6680', '#1a2030'), '#9aa8c4', 1);
  });
}
function buildTurretBarrel() {
  // Points right (angle 0); rotated toward the player.
  return makeSprite(34, 14, (c) => {
    c.fillStyle = '#3a4458';
    c.fillRect(-2, -3, 17, 6);
    c.fillStyle = '#b8c4dc';
    c.fillRect(-2, -3, 17, 1.4);
    c.fillStyle = '#222a38';
    c.fillRect(13, -3.6, 4, 7.2);
    circle(c, -4, 0, 6, radial(c, -4, 0, 6, '#c8d4ee', '#4a5570'), '#e8eefc', 0.8);
    circle(c, -4, 0, 2.2, '#ff5a5a');
  });
}
function buildTwinBase() {
  return makeSprite(38, 38, (c) => {
    poly(c, [-16, -12, -12, -16, 12, -16, 16, -12, 16, 12, 12, 16, -12, 16, -16, 12], radial(c, 0, 0, 18, '#9a8c70', '#3a3226'), '#e8dcc0', 1);
    c.strokeStyle = '#ffdd33';
    c.lineWidth = 2;
    c.setLineDash([3, 3]);
    c.strokeRect(-13, -13, 26, 26);
    c.setLineDash([]);
    circle(c, 0, 0, 9, radial(c, 0, 0, 9, '#6a604a', '#201a12'), '#c8b890', 1);
  });
}
function buildTwinBarrel() {
  return makeSprite(40, 22, (c) => {
    c.fillStyle = '#4a4232';
    c.fillRect(0, -7, 18, 4);
    c.fillRect(0, 3, 18, 4);
    c.fillStyle = '#e0d0a8';
    c.fillRect(0, -7, 18, 1.2);
    c.fillRect(0, 3, 18, 1.2);
    c.fillStyle = '#1a160e';
    c.fillRect(16, -7.5, 4, 5);
    c.fillRect(16, 2.5, 4, 5);
    poly(c, [-8, -9, 4, -9, 8, -4, 8, 4, 4, 9, -8, 9], radial(c, -2, 0, 10, '#c8b890', '#5a5038'), '#f0e4c8', 0.8);
    circle(c, -1, 0, 2.4, '#ffdd33');
  });
}
function buildSilo() {
  return makeSprite(32, 32, (c) => {
    circle(c, 0, 0, 14.5, radial(c, 0, 0, 15, '#7a8296', '#262a36'), '#c8d0e4', 1);
    c.save();
    c.beginPath();
    c.arc(0, 0, 13, 0, Math.PI * 2);
    c.clip();
    for (let i = -16; i < 16; i += 6) {
      c.fillStyle = '#ffcc33';
      c.beginPath();
      c.moveTo(i, -16);
      c.lineTo(i + 3, -16);
      c.lineTo(i + 3 + 32, 16);
      c.lineTo(i + 32, 16);
      c.fill();
    }
    c.restore();
    circle(c, 0, 0, 9, radial(c, 0, 0, 9, '#5a6070', '#1a1e28'), '#9aa2b8', 1);
  });
}
function buildBunker(theme: string) {
  return makeSprite(62, 62, (c) => {
    poly(c, [-28, -20, -20, -28, 20, -28, 28, -20, 28, 20, 20, 28, -20, 28, -28, 20], radial(c, 0, 0, 34, '#9098ac', '#2a2e3a'), '#e0e6f4', 1.4);
    poly(c, [-20, -14, -14, -20, 14, -20, 20, -14, 20, 14, 14, 20, -14, 20, -20, 14], radial(c, 0, 0, 24, '#6a7286', '#20242e'), '#aab2c6', 1);
    for (const [x, y] of [[-23, -23], [23, -23], [-23, 23], [23, 23]]) circle(c, x!, y!, 1.8, '#d8e0f0');
    c.fillStyle = '#10131a';
    c.fillRect(-12, -3, 24, 6);
    c.fillStyle = theme;
    c.fillRect(-11, -1.5, 22, 3);
  });
}
function buildGenerator(theme: string) {
  return makeSprite(62, 62, (c) => {
    circle(c, 0, 0, 28, radial(c, 0, 0, 30, '#8a92a6', '#262a36'), '#e0e6f4', 1.4);
    for (let i = 0; i < 6; i++) {
      c.save();
      c.rotate((i / 6) * Math.PI * 2);
      c.fillStyle = '#3a4050';
      c.fillRect(-3, -27, 6, 9);
      c.fillStyle = theme;
      c.fillRect(-1.5, -25, 3, 5);
      c.restore();
    }
    circle(c, 0, 0, 15, '#15181f', '#aab2c6', 1.2);
    circle(c, 0, 0, 10, radial(c, 0, 0, 10, '#ffffff', theme));
  });
}
function buildPod() {
  return makeSprite(20, 20, (c) => {
    circle(c, 0, 0, 7, radial(c, 0, 0, 7, '#ffffff', '#4a7ad8'), '#cfe4ff', 1);
    c.strokeStyle = '#5ff3f0';
    c.lineWidth = 1.5;
    c.beginPath();
    c.ellipse(0, 0, 9.5, 3.5, 0, 0, Math.PI * 2);
    c.stroke();
  });
}
function buildMissile() {
  return makeSprite(8, 18, (c) => {
    poly(c, sym([0, -8, 2.5, -4, 2.5, 6, 4, 8, 0, 7]), '#d8ffd0', '#7cff6b', 0.8);
  });
}

// ---- more air enemies

function buildInterceptor() {
  return makeSprite(28, 30, (c) => {
    poly(c, sym([0, 14, 6, 2, 13, -5, 12, -12, 4, -6, 0, -12]), hgrad(c, 26, ['#123a6a', '#4fb4ff', '#123a6a']), '#c8eaff', 1);
    poly(c, sym([0, 8, 2.5, -2, 0, -4]), '#e8fbff');
    circle(c, -9, -9, 1.6, '#ff4fd8');
    circle(c, 9, -9, 1.6, '#ff4fd8');
  });
}

function buildBomber() {
  return makeSprite(76, 58, (c) => {
    poly(c, sym([0, 24, 14, 19, 35, 4, 36, -6, 22, -14, 9, -26, 0, -22]), hgrad(c, 72, ['#2a2040', '#8a78b8', '#3a3058', '#8a78b8', '#2a2040']), '#e0d8ff', 1.2);
    // engines at the back (top)
    for (const x of [-22, -10, 10, 22]) {
      c.fillStyle = '#16121f';
      c.fillRect(x - 3, -20, 6, 8);
    }
    // bomb bay
    c.fillStyle = '#16121f';
    c.fillRect(-9, -4, 18, 16);
    for (let i = 0; i < 4; i++) {
      c.fillStyle = i % 2 ? '#ffcc33' : '#16121f';
      c.fillRect(-9, -4 + i * 4, 18, 2);
    }
    circle(c, 0, 17, 3.5, radial(c, 0, 17, 3.5, '#fff', '#b28cff'));
    circle(c, -30, 2, 2, '#5ff3f0');
    circle(c, 30, 2, 2, '#5ff3f0');
  });
}

function buildSaucer() {
  return makeSprite(40, 40, (c) => {
    c.beginPath();
    c.ellipse(0, 0, 18, 18, 0, 0, Math.PI * 2);
    c.fillStyle = radial(c, 0, 0, 18, '#9fe8c8', '#1f4a3a');
    c.fill();
    c.strokeStyle = '#d8ffee';
    c.lineWidth = 1;
    c.stroke();
    c.strokeStyle = 'rgba(0,0,0,0.4)';
    c.beginPath();
    c.arc(0, 0, 12.5, 0, Math.PI * 2);
    c.stroke();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      circle(c, Math.cos(a) * 15.5, Math.sin(a) * 15.5, 1.6, i % 2 ? '#ffdd33' : '#7cff6b');
    }
    circle(c, 0, 0, 7, radial(c, 0, 0, 7, '#ffffff', '#3ad8a0'), '#e8fff6', 1);
  });
}

function buildLancer() {
  return makeSprite(18, 40, (c) => {
    poly(c, sym([0, 19, 3, 6, 7, -11, 8, -17, 3, -14, 0, -16]), hgrad(c, 16, ['#6a1a10', '#ff6a3d', '#6a1a10']), '#ffd0b8', 1);
    poly(c, sym([0, 19, 1.5, 10, 0, 8]), '#ffffff');
    circle(c, 0, -6, 2, '#ffdd33');
  });
}

// ---- more ground turrets

function buildFlakBase() {
  return makeSprite(34, 34, (c) => {
    poly(c, [-15, -11, -11, -15, 11, -15, 15, -11, 15, 11, 11, 15, -11, 15, -15, 11], radial(c, 0, 0, 18, '#7a8a78', '#263024'), '#d0e4cc', 1);
    for (const [x, y] of [[-11, -11], [11, -11], [-11, 11], [11, 11]]) circle(c, x!, y!, 1.8, '#ffdd33');
    circle(c, 0, 0, 8, radial(c, 0, 0, 8, '#55644f', '#141a12'), '#a8bca2', 1);
  });
}
function buildFlakBarrel() {
  return makeSprite(36, 20, (c) => {
    for (const y of [-5, 0, 5]) {
      c.fillStyle = '#3a4636';
      c.fillRect(0, y - 1.6, 16, 3.2);
      c.fillStyle = '#1a2018';
      c.fillRect(14, y - 2, 3, 4);
    }
    circle(c, -2, 0, 7, radial(c, -2, 0, 7, '#c8dcc0', '#4a5a44'), '#eef8e8', 0.8);
    circle(c, -2, 0, 2.2, '#ff7a3d');
  });
}
function buildSpinner() {
  return makeSprite(38, 38, (c) => {
    circle(c, 0, 0, 13, radial(c, 0, 0, 14, '#8a7090', '#2a1a30'), '#ecd8f4', 1);
    for (let i = 0; i < 4; i++) {
      c.save();
      c.rotate((i / 4) * Math.PI * 2);
      poly(c, [-3.5, 8, 3.5, 8, 2.5, 17, -2.5, 17], '#4a3454', '#e0c8ec', 0.8);
      circle(c, 0, 16, 2, '#ff4fd8');
      c.restore();
    }
    circle(c, 0, 0, 5.5, radial(c, 0, 0, 5.5, '#ffffff', '#ff4fd8'));
  });
}
function buildCannonBase() {
  return makeSprite(62, 62, (c) => {
    const pts: number[] = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      pts.push(Math.cos(a) * 29, Math.sin(a) * 29);
    }
    poly(c, pts, radial(c, 0, 0, 30, '#a08a78', '#30241c'), '#f4e4d4', 1.4);
    c.strokeStyle = '#ffcc33';
    c.lineWidth = 2;
    c.setLineDash([4, 4]);
    c.beginPath();
    c.arc(0, 0, 21, 0, Math.PI * 2);
    c.stroke();
    c.setLineDash([]);
    circle(c, 0, 0, 15, radial(c, 0, 0, 15, '#6a5646', '#1a120c'), '#d8c4b0', 1.2);
  });
}
function buildCannonBarrel() {
  return makeSprite(64, 26, (c) => {
    c.fillStyle = '#4a3a2e';
    c.fillRect(0, -5.5, 28, 11);
    c.fillStyle = '#e8d4c0';
    c.fillRect(0, -5.5, 28, 2);
    c.fillStyle = '#231a12';
    c.fillRect(24, -7, 6, 14);
    poly(c, [-12, -11, 6, -11, 11, -5, 11, 5, 6, 11, -12, 11], radial(c, -2, 0, 14, '#c8b4a0', '#5a4636'), '#f8ecdc', 1);
    circle(c, -2, 0, 3, '#ff7a3d');
  });
}
function buildRadarBase() {
  return makeSprite(34, 34, (c) => {
    circle(c, 0, 0, 14, radial(c, 0, 0, 15, '#7a8aa0', '#202838'), '#d0dcf0', 1);
    circle(c, 0, 0, 4, '#3a4458', '#aab6cc', 1);
  });
}
function buildRadarDish() {
  return makeSprite(34, 18, (c) => {
    c.beginPath();
    c.ellipse(0, 0, 15, 6, 0, 0, Math.PI * 2);
    c.fillStyle = radial(c, 0, -2, 15, '#f4f8ff', '#7a8aa8');
    c.fill();
    c.strokeStyle = '#ffffff';
    c.lineWidth = 0.8;
    c.stroke();
    c.strokeStyle = '#3a4458';
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(0, -8);
    c.stroke();
    circle(c, 0, -8, 1.8, '#5ff3f0');
  });
}

/** The boss's armoured hull (the guns and the core are drawn on top, live). */
function buildBossHull(trim: string) {
  return makeSprite(320, 170, (c) => {
    // wings
    poly(c, sym([0, -40, 70, -44, 150, -6, 154, 22, 120, 40, 96, 34, 60, 52, 0, 60]), hgrad(c, 300, ['#1c2030', '#5a6278', '#2a3042', '#5a6278', '#1c2030']), '#c8d0e4', 1.6);
    // trim stripes
    c.strokeStyle = trim;
    c.lineWidth = 2.5;
    c.beginPath();
    c.moveTo(-140, -2);
    c.lineTo(-66, -34);
    c.lineTo(66, -34);
    c.lineTo(140, -2);
    c.stroke();
    // centre block
    poly(c, sym([0, -72, 30, -70, 52, -44, 56, 30, 34, 66, 0, 72]), hgrad(c, 110, ['#262b3c', '#8a94ac', '#262b3c']), '#e8eefc', 1.6);
    // panel lines
    c.strokeStyle = 'rgba(0,0,0,0.45)';
    c.lineWidth = 1;
    for (const y of [-50, -20, 44]) {
      c.beginPath();
      c.moveTo(-50, y);
      c.lineTo(50, y);
      c.stroke();
    }
    // gun mounts and the core socket
    for (const x of [-92, 92]) circle(c, x, 22, 22, radial(c, x, 22, 22, '#4a5268', '#141824'), '#aab2c6', 1.2);
    circle(c, 0, 8, 34, '#0c0e16', trim, 2);
    // vents
    for (let i = 0; i < 5; i++) {
      c.fillStyle = trim;
      c.globalAlpha = 0.8;
      c.fillRect(-26 + i * 11, -62, 6, 10);
      c.globalAlpha = 1;
    }
    for (const x of [-130, -112, 112, 130]) circle(c, x, 8, 2.5, '#ffdd33');
  });
}

export interface SpriteSet {
  player: Sprite;
  dart: Sprite;
  swooper: Sprite;
  gunship: Sprite;
  mine: Sprite;
  carrier: Sprite;
  enemyMissile: Sprite;
  turretBase: Sprite;
  turretBarrel: Sprite;
  twinBase: Sprite;
  twinBarrel: Sprite;
  silo: Sprite;
  bunker: Sprite;
  generator: Sprite;
  pod: Sprite;
  missile: Sprite;
  bossHull: Sprite;
  interceptor: Sprite;
  bomber: Sprite;
  saucer: Sprite;
  lancer: Sprite;
  flakBase: Sprite;
  flakBarrel: Sprite;
  spinner: Sprite;
  cannonBase: Sprite;
  cannonBarrel: Sprite;
  radarBase: Sprite;
  radarDish: Sprite;
}

/** Builds the sprites for a stage's colour theme. */
export function buildSprites(accent: string, bossTrim: string): SpriteSet {
  return {
    player: buildPlayer(),
    dart: buildDart(),
    swooper: buildSwooper(),
    gunship: buildGunship(),
    mine: buildMine(),
    carrier: buildCarrier(),
    enemyMissile: buildEnemyMissile(),
    turretBase: buildTurretBase(),
    turretBarrel: buildTurretBarrel(),
    twinBase: buildTwinBase(),
    twinBarrel: buildTwinBarrel(),
    silo: buildSilo(),
    bunker: buildBunker(accent),
    generator: buildGenerator(accent),
    pod: buildPod(),
    missile: buildMissile(),
    bossHull: buildBossHull(bossTrim),
    interceptor: buildInterceptor(),
    bomber: buildBomber(),
    saucer: buildSaucer(),
    lancer: buildLancer(),
    flakBase: buildFlakBase(),
    flakBarrel: buildFlakBarrel(),
    spinner: buildSpinner(),
    cannonBase: buildCannonBase(),
    cannonBarrel: buildCannonBarrel(),
    radarBase: buildRadarBase(),
    radarDish: buildRadarDish(),
  };
}
