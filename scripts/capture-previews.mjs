/**
 * Records the animated GIF shown on each game's library card (src/games/<id>/preview.gif).
 *
 *   npm run dev                       # in one terminal
 *   npm run previews [-- <id> ...]    # in another (all games if no ids are given)
 *
 * Opens each game straight from its link (#/play/<id>) in a headless Chrome or Edge, waits for its
 * start screen, then grabs a short burst of frames and encodes them as a looping GIF.
 * Set BROWSER=<path to chrome/edge> if it can't find one, URL=... if the dev server isn't on :5173,
 * and GPU=1 to render on the graphics card instead of in software (needed for smooth 3D).
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { PNG } from 'pngjs';
import gifenc from 'gifenc';

const { GIFEncoder, quantize, applyPalette } = gifenc;

const BASE = process.env.URL ?? 'http://localhost:5173/';
// Captured at this size, then halved for the GIF (sharper than recording small).
const VIEW = { width: 960, height: 600 };
const OUT = { width: 480, height: 300 };
const FPS = 10;
const SECONDS = 3.2;
/** Time for the game's code, models and intro to settle before recording. */
const WARMUP_MS = 4000;
/** GIF palette size (including the transparent colour). */
const COLORS = 128;
/** Summed RGB difference below which a pixel counts as unchanged from the previous frame. */
const CHANGE_THRESHOLD = 36;

const root = fileURLToPath(new URL('..', import.meta.url));
const gamesDir = `${root}src/games/`;
const CACHE = `${root}node_modules/.cache/previews/`;
const named = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const ids = named.length ? named : readdirSync(gamesDir).filter((d) => existsSync(`${gamesDir}${d}/meta.ts`));

function findBrowser() {
  const candidates = [
    process.env.BROWSER,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ];
  const found = candidates.find((p) => p && existsSync(p));
  if (!found) throw new Error('No Chrome or Edge found: set BROWSER=<path to the browser executable>');
  return found;
}

/** Box-filter downscale of RGBA pixels by an integer factor. */
function downscale(src, w, h, f) {
  const ow = w / f;
  const oh = h / f;
  const out = new Uint8Array(ow * oh * 4);
  for (let y = 0; y < oh; y++)
    for (let x = 0; x < ow; x++)
      for (let c = 0; c < 4; c++) {
        let sum = 0;
        for (let dy = 0; dy < f; dy++) for (let dx = 0; dx < f; dx++) sum += src[((y * f + dy) * w + x * f + dx) * 4 + c];
        out[(y * ow + x) * 4 + c] = sum / (f * f);
      }
  return out;
}

// --encode-only: re-encode the frames cached by the last capture (for tuning the GIF settings).
if (process.argv.includes('--encode-only')) {
  const size = OUT.width * OUT.height * 4;
  for (const id of ids) {
    const raw = readFileSync(`${CACHE}${id}.bin`);
    encode(id, Array.from({ length: raw.length / size }, (_, i) => new Uint8Array(raw.subarray(i * size, (i + 1) * size))));
  }
  process.exit(0);
}

const browser = await puppeteer.launch({
  executablePath: findBrowser(),
  headless: true,
  // GPU=1 renders on the graphics card (much faster for 3D games); otherwise software WebGL.
  args: ['--autoplay-policy=user-gesture-required', '--mute-audio', ...(process.env.GPU ? ['--ignore-gpu-blocklist'] : ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'])],
  defaultViewport: VIEW,
  // Software WebGL (no GPU in headless) can take a while per frame.
  protocolTimeout: 300_000,
});

try {
  for (const id of ids) {
    const page = await browser.newPage();
    page.on('pageerror', (e) => console.warn(`  [${id}] page error: ${e.message}`));
    await page.goto(`${BASE}#/play/${id}`, { waitUntil: 'load', timeout: 60_000 });
    await page.waitForSelector('.gg-window canvas', { timeout: 60_000 });
    await new Promise((r) => setTimeout(r, WARMUP_MS));

    const frames = [];
    const frameMs = 1000 / FPS;
    const count = Math.round(SECONDS * FPS);
    let next = Date.now();
    for (let i = 0; i < count; i++) {
      const png = PNG.sync.read(Buffer.from(await page.screenshot({ type: 'png' })));
      frames.push(downscale(png.data, png.width, png.height, png.width / OUT.width));
      next += frameMs;
      await new Promise((r) => setTimeout(r, Math.max(0, next - Date.now())));
    }
    await page.close();
    mkdirSync(CACHE, { recursive: true });
    writeFileSync(`${CACHE}${id}.bin`, Buffer.concat(frames.map((f) => Buffer.from(f))));
    encode(id, frames);
  }
} finally {
  await browser?.close();
}

/**
 * Encodes the frames as a looping GIF that stays small: one shared palette (steady colours), and
 * after the first frame only the pixels that changed are stored; the rest are transparent, so the
 * previous frame shows through. Small flickers (twinkling stars) count as unchanged.
 */
function encode(id, frames) {
  const sample = new Uint8Array(frames.length * frames[0].length);
  frames.forEach((f, i) => sample.set(f, i * f.length));
  const palette = quantize(sample, COLORS - 1, { format: 'rgb565' });
  const clear = palette.length; // the extra index: transparent
  palette.push([0, 0, 0]);
  const shown = frames[0].slice(); // what the viewer currently sees, RGBA
  const gif = GIFEncoder();
  frames.forEach((f, i) => {
    const index = applyPalette(f, palette.slice(0, clear), 'rgb565');
    if (i > 0) {
      for (let p = 0; p < index.length; p++) {
        const o = p * 4;
        const d = Math.abs(f[o] - shown[o]) + Math.abs(f[o + 1] - shown[o + 1]) + Math.abs(f[o + 2] - shown[o + 2]);
        if (d <= CHANGE_THRESHOLD) index[p] = clear;
        else {
          const c = palette[index[p]];
          shown[o] = c[0];
          shown[o + 1] = c[1];
          shown[o + 2] = c[2];
        }
      }
    } else {
      for (let p = 0; p < index.length; p++) palette[index[p]].forEach((v, c) => (shown[p * 4 + c] = v));
    }
    gif.writeFrame(index, OUT.width, OUT.height, {
      ...(i === 0 ? { palette, repeat: 0 } : {}),
      delay: 1000 / FPS,
      transparent: true,
      transparentIndex: clear,
      dispose: 1,
    });
  });
  gif.finish();
  const file = `${gamesDir}${id}/preview.gif`;
  writeFileSync(file, gif.bytes());
  console.log(`${id}: ${frames.length} frames, ${(gif.bytes().length / 1024).toFixed(0)} KB → ${file}`);
}
