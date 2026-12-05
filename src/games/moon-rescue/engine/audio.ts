/** Synthesised sounds (Web Audio): no audio files to download. */
const MUTE_KEY = 'moon-rescue:muted';

export function loadMuted() {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

export class Sound {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private engine: { src: AudioBufferSourceNode; gain: GainNode; filter: BiquadFilterNode } | null = null;
  private last = new Map<string, number>();
  muted = loadMuted();

  /** Called when the game opens (a click, so browsers allow audio). */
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
    this.thrust(0);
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
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.out);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private noise(dur: number, vol: number, f0: number, f1: number, at = 0) {
    const c = this.ctx;
    if (!c || !this.out || !this.noiseBuf) return;
    const t = c.currentTime + at;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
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

  /** The engine roars while thrusting: 0 = off, 1 = full burn. */
  thrust(level: number) {
    const c = this.ctx;
    if (!c || !this.out || !this.noiseBuf) return;
    if (level > 0 && !this.engine) {
      const src = c.createBufferSource();
      src.buffer = this.noiseBuf;
      src.loop = true;
      const filter = c.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 500;
      const gain = c.createGain();
      gain.gain.value = 0.0001;
      src.connect(filter).connect(gain).connect(this.out);
      src.start();
      this.engine = { src, gain, filter };
    }
    if (!this.engine) return;
    const t = c.currentTime;
    this.engine.gain.gain.setTargetAtTime(level > 0 ? 0.05 + 0.07 * level : 0.0001, t, 0.04);
    this.engine.filter.frequency.setTargetAtTime(380 + 600 * level, t, 0.05);
    if (level <= 0) {
      const e = this.engine;
      this.engine = null;
      e.src.stop(t + 0.3);
    }
  }

  shoot() {
    if (this.ok('shoot', 0.07)) this.tone('square', 1300, 500, 0.06, 0.035);
  }
  ricochet() {
    if (this.ok('ric', 0.06)) this.tone('triangle', 2400, 1700, 0.05, 0.03);
  }
  alienShot() {
    if (this.ok('ashot', 0.08)) this.tone('sawtooth', 520, 260, 0.14, 0.03);
  }
  alienHit(kind: number) {
    if (!this.ok('ahit', 0.04)) return;
    this.noise(0.25, 0.14, 2600, 120);
    this.tone('square', 440 + kind * 120, 90, 0.18, 0.05);
  }
  /** Two rocks knocking together. */
  clack() {
    if (!this.ok('clack', 0.08)) return;
    this.noise(0.08, 0.1, 1400, 300);
    this.tone('triangle', 260, 180, 0.06, 0.04);
  }
  crash() {
    this.noise(1.2, 0.42, 3200, 40);
    this.tone('sawtooth', 300, 30, 1, 0.12);
  }
  bump() {
    if (this.ok('bump', 0.15)) {
      this.tone('square', 160, 70, 0.12, 0.09);
      this.noise(0.1, 0.12, 1800, 200);
    }
  }
  land() {
    this.noise(0.25, 0.14, 700, 80);
    this.tone('sine', 120, 70, 0.2, 0.12);
  }
  pickup() {
    this.arp([523, 659, 784, 1047], 0.07, 0.16, 0.06, 'triangle');
  }
  dock() {
    this.tone('sine', 200, 900, 0.5, 0.06);
    this.arp([784, 988, 1175, 1568], 0.08, 0.2, 0.06, 'square', 0.45);
  }
  release() {
    this.tone('square', 300, 120, 0.12, 0.06);
    this.noise(0.15, 0.1, 1200, 200);
  }
  morph() {
    for (let i = 0; i < 3; i++) this.tone('sawtooth', 160, 900, 0.32, 0.05, i * 0.18);
  }
  meteorWarn() {
    if (this.ok('mwarn', 0.4)) this.tone('triangle', 1600, 1600, 0.06, 0.04);
  }
  meteorHit() {
    this.noise(0.4, 0.2, 1500, 60);
  }
  lowFuel() {
    if (this.ok('fuel', 0.9)) this.tone('square', 880, 880, 0.12, 0.04);
  }
  extraLife() {
    this.arp([523, 659, 784, 1047, 1319], 0.08, 0.1, 0.06);
  }
  waveClear() {
    this.arp([392, 523, 659, 784, 1047, 784, 1047], 0.11, 0.25, 0.06, 'triangle');
  }
  gameOver() {
    this.arp([523, 466, 392, 330, 262], 0.22, 0.4, 0.07, 'triangle');
  }
}
