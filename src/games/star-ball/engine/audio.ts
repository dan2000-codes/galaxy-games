/** Synthesised pinball sounds (Web Audio): no audio files to download. */
const MUTE_KEY = 'star-ball:muted';

export function loadMuted() {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

const LANE_NOTES = [784, 988, 1175, 1568];

export class Sound {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private last = new Map<string, number>();
  muted = loadMuted();

  enable() {
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      const c = new AC();
      this.ctx = c;
      this.out = c.createGain();
      this.out.gain.value = this.muted ? 0 : 0.5;
      this.out.connect(c.destination);
      this.noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    void this.ctx.resume();
  }

  disable() {
    void this.ctx?.suspend();
  }

  setMuted(m: boolean) {
    this.muted = m;
    try {
      localStorage.setItem(MUTE_KEY, m ? '1' : '0');
    } catch {
      /* private mode */
    }
    if (this.ctx && this.out) this.out.gain.setTargetAtTime(m ? 0 : 0.5, this.ctx.currentTime, 0.02);
  }

  private ok(name: string, gap: number) {
    if (!this.ctx || this.ctx.state !== 'running') return false;
    const now = this.ctx.currentTime;
    if ((this.last.get(name) ?? -9) + gap > now) return false;
    this.last.set(name, now);
    return true;
  }

  private tone(type: OscillatorType, f0: number, f1: number, dur: number, vol: number, at = 0) {
    const c = this.ctx;
    if (!c || !this.out) return;
    const t = c.currentTime + at;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.out);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private noise(dur: number, vol: number, f0: number, f1: number, at = 0, type: BiquadFilterType = 'lowpass') {
    const c = this.ctx;
    if (!c || !this.out || !this.noiseBuf) return;
    const t = c.currentTime + at;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.out);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }

  private arp(notes: number[], gap: number, dur: number, vol: number, type: OscillatorType = 'square', at = 0) {
    notes.forEach((f, i) => this.tone(type, f, f, dur, vol, at + i * gap));
  }

  flipper() {
    if (!this.ok('flip', 0.04)) return;
    this.noise(0.05, 0.12, 3000, 400, 0, 'bandpass');
    this.tone('sine', 140, 60, 0.07, 0.15);
  }
  bumper(i: number) {
    if (!this.ok(`bump${i}`, 0.04)) return;
    const f = [520, 440, 620][i] ?? 500;
    this.tone('sine', f, f * 0.5, 0.22, 0.22);
    this.tone('triangle', f * 2, f, 0.12, 0.08);
    this.noise(0.04, 0.12, 4000, 800);
  }
  sling() {
    if (!this.ok('sling', 0.05)) return;
    this.tone('square', 220, 70, 0.08, 0.1);
    this.noise(0.05, 0.12, 2500, 300);
  }
  rollover(i: number) {
    if (this.ok(`roll${i}`, 0.08)) this.tone('triangle', LANE_NOTES[i % 4]!, LANE_NOTES[i % 4]!, 0.35, 0.12);
  }
  lanesComplete() {
    this.arp([...LANE_NOTES, 2093], 0.07, 0.3, 0.09, 'triangle');
  }
  drop() {
    if (!this.ok('drop', 0.04)) return;
    this.noise(0.12, 0.2, 900, 120);
    this.tone('sine', 110, 50, 0.12, 0.18);
  }
  target() {
    if (this.ok('target', 0.04)) this.tone('square', 1500, 900, 0.06, 0.06);
  }
  spinner() {
    if (this.ok('spin', 0.035)) this.tone('square', 2400, 1800, 0.025, 0.04);
  }
  holeIn() {
    this.tone('sawtooth', 700, 50, 1.1, 0.09);
    this.noise(1, 0.15, 2000, 80);
  }
  holeOut() {
    this.tone('sawtooth', 70, 900, 0.35, 0.09);
    this.noise(0.3, 0.2, 300, 4000);
  }
  launch(power: number) {
    this.noise(0.25, 0.15 + power * 0.15, 800 + power * 2000, 200);
    this.tone('sine', 90, 40, 0.2, 0.2);
  }
  plungerPull() {
    if (this.ok('pull', 0.15)) this.tone('triangle', 200, 260, 0.1, 0.03);
  }
  skill() {
    this.arp([1568, 2093, 2637, 3136], 0.05, 0.25, 0.07, 'triangle');
  }
  combo(n: number) {
    this.arp([523, 659, 784].map((f) => f * (1 + n * 0.12)), 0.06, 0.15, 0.08);
  }
  jackpot() {
    const chord = [523, 659, 784, 1047];
    for (let r = 0; r < 3; r++) this.arp(chord.map((f) => f * (1 + r * 0.26)), 0.06, 0.25, 0.08, 'square', r * 0.3);
    this.noise(1.2, 0.15, 6000, 1000, 0, 'highpass');
  }
  multiball() {
    for (let i = 0; i < 4; i++) {
      this.tone('sawtooth', 300, 900, 0.3, 0.07, i * 0.35);
    }
    this.arp([392, 523, 659, 784, 1047, 1319], 0.08, 0.3, 0.08, 'square', 1.4);
    this.tone('sine', 60, 30, 1.5, 0.3);
  }
  extraBall() {
    this.arp([784, 988, 1175, 1568, 1175, 1568], 0.09, 0.2, 0.08);
  }
  bigEvent() {
    this.arp([440, 554, 659, 880], 0.07, 0.25, 0.08);
  }
  drain() {
    this.arp([392, 330, 262, 196], 0.18, 0.35, 0.09, 'triangle');
  }
  saved() {
    this.arp([660, 880, 1320], 0.08, 0.2, 0.08, 'triangle');
  }
  tilt() {
    this.tone('sawtooth', 90, 80, 0.8, 0.15);
  }
  nudge() {
    this.noise(0.12, 0.2, 400, 60);
  }
  tick() {
    if (this.ok('tick', 0.03)) this.tone('square', 1800, 1800, 0.02, 0.04);
  }
  rampIn() {
    if (this.ok('rampIn', 0.2)) this.noise(0.5, 0.1, 600, 2500, 0, 'bandpass');
  }
  rampMade(k: number) {
    this.arp(k ? [659, 880, 1319] : [587, 784, 1175], 0.06, 0.25, 0.09, 'square');
    this.noise(0.4, 0.12, 5000, 800, 0, 'highpass');
  }
  lock() {
    this.tone('sawtooth', 200, 60, 0.6, 0.12);
    this.arp([392, 523, 784], 0.12, 0.3, 0.09, 'square', 0.2);
  }
  missionStart() {
    this.arp([330, 440, 554, 659, 880], 0.09, 0.3, 0.08, 'triangle');
    this.tone('sine', 80, 160, 0.8, 0.2);
  }
  kickback() {
    this.noise(0.2, 0.3, 1500, 100);
    this.tone('square', 120, 400, 0.15, 0.12);
  }
  gameOver() {
    this.arp([523, 494, 440, 392, 349, 330], 0.2, 0.4, 0.08, 'triangle');
  }
}
