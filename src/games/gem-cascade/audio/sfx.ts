/**
 * Tiny synthesized sound effects via WebAudio – no asset files to manage.
 * Routed through the shared master bus in ./context so the mute button covers everything.
 */
import { getAudio, isMuted, setMuted } from './context';

function tone(freq: number, durMs: number, type: OscillatorType = 'sine', gain = 0.15, slideTo?: number, delayMs = 0) {
  if (isMuted()) return;
  const a = getAudio();
  if (!a) return;
  const { ctx } = a;
  const t0 = ctx.currentTime + delayMs / 1000;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + durMs / 1000);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + durMs / 1000);
  osc.connect(g).connect(a.master);
  osc.start(t0);
  osc.stop(t0 + durMs / 1000 + 0.05);
}

let noiseBuf: AudioBuffer | null = null;

/** A burst of filtered noise – the body of an explosion. The filter sweeps down as it decays. */
function noiseBurst(durS: number, gain: number, fromHz: number, toHz: number, type: BiquadFilterType = 'lowpass') {
  if (isMuted()) return;
  const a = getAudio();
  if (!a) return;
  const { ctx } = a;
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const t0 = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.setValueAtTime(fromHz, t0);
  filter.frequency.exponentialRampToValueAtTime(toHz, t0 + durS);
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + durS);
  src.connect(filter).connect(g).connect(a.master);
  src.start(t0, Math.random());
  src.stop(t0 + durS + 0.05);
}

// Pentatonic scale so cascades always sound musical.
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
const note = (step: number) => 440 * Math.pow(2, SCALE[Math.min(step, SCALE.length - 1)] / 12);

export const sfx = {
  setMuted,
  isMuted,
  select: () => tone(660, 60, 'triangle', 0.08),
  swap: () => tone(380, 120, 'sine', 0.1, 520),
  invalid: () => tone(220, 160, 'square', 0.05, 150),
  match: (chain: number) => {
    tone(note(chain), 180, 'triangle', 0.14);
    tone(note(chain + 2), 220, 'sine', 0.08, undefined, 50);
  },
  special: () => tone(300, 420, 'sawtooth', 0.07, 1200),
  blast: () => {
    tone(120, 380, 'sine', 0.25, 40);
    tone(900, 250, 'triangle', 0.06, 300);
  },
  /** Explosion scaled by power tier (1–4): longer, deeper and louder as it grows. */
  explode: (power: number) => {
    const p = Math.min(4, Math.max(1, power));
    noiseBurst(0.18 + p * 0.14, 0.08 + p * 0.05, 900 + p * 500, 120, 'lowpass');
    tone(110 - p * 12, 220 + p * 120, 'sine', 0.1 + p * 0.06, 32); // falling sub-bass thump
    if (p >= 4) tone(60, 900, 'sine', 0.22, 24, 60); // deep rumble tail
  },
  win: () => [0, 2, 4, 5, 7].forEach((s, i) => tone(note(s), 260, 'triangle', 0.12, undefined, i * 110)),
  lose: () => [4, 2, 0].forEach((s, i) => tone(note(s) / 2, 320, 'sine', 0.12, undefined, i * 160)),
};
