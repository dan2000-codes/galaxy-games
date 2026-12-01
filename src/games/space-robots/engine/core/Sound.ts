// Retro sound effects generated with the Web Audio API, so no sound files are needed.
// Browsers only allow audio after a user gesture, so start.ts calls unlockAudio on the first key press.

let ctx: AudioContext | null = null;

export function unlockAudio() {
  if (!ctx) ctx = new AudioContext();
  if (ctx.state === 'suspended') void ctx.resume();
}

function tone(type: OscillatorType, from: number, to: number, dur: number, vol: number) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + dur);
  gain.gain.setValueAtTime(vol, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + dur);
}

function noise(dur: number, vol: number) {
  if (!ctx) return;
  const len = Math.floor(ctx.sampleRate * dur);
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  const gain = ctx.createGain();
  src.buffer = buffer;
  gain.gain.value = vol;
  src.connect(gain).connect(ctx.destination);
  src.start();
}

const MARCH_NOTES = [110, 98, 87, 82];

export const Sound = {
  shoot: () => tone('square', 1400, 300, 0.08, 0.06),
  enemyShoot: () => tone('sawtooth', 320, 140, 0.1, 0.04),
  hit: () => noise(0.18, 0.25),
  march: (step: number) => {
    const note = MARCH_NOTES[step % MARCH_NOTES.length] ?? 100;
    tone('square', note, note * 0.9, 0.06, 0.08);
  },
  playerDie: () => { noise(0.8, 0.35); tone('sawtooth', 500, 40, 0.8, 0.08); },
  extraLife: () => tone('square', 600, 1800, 0.4, 0.06),
  missionStart: () => tone('triangle', 220, 880, 0.5, 0.12),
  deploy: () => tone('square', 900, 1300, 0.05, 0.04),
  bonus: () => tone('triangle', 600, 2400, 0.35, 0.12),
  dive: () => tone('sine', 1400, 300, 0.5, 0.05),
  charge: (dur: number) => tone('sine', 150, 1200, dur, 0.06),
  beam: (dur: number) => { tone('sawtooth', 110, 90, dur, 0.07); noise(dur, 0.05); },
  shieldHit: () => tone('square', 500, 250, 0.05, 0.05),
  robotChirp: () => { tone('square', 1800, 600, 0.08, 0.05); tone('square', 400, 1600, 0.12, 0.04); },
  fireball: () => { noise(0.35, 0.12); tone('sawtooth', 160, 60, 0.35, 0.06); },
  bossHit: () => tone('square', 200, 80, 0.15, 0.1),
  bossDie: () => { noise(1.5, 0.4); tone('sawtooth', 300, 30, 1.5, 0.1); },
};
