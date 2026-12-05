/** Synthesised sound effects (Web Audio): no audio files to download. */
const MUTE_KEY = 'space-shooter:muted';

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
  private beam: { oscs: OscillatorNode[]; gain: GainNode } | null = null;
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
    this.laser(false);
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
    g.gain.setValueAtTime(vol, t);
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

  shoot() {
    if (this.ok('shoot', 0.075)) this.tone('square', 980, 320, 0.05, 0.035);
  }
  missile() {
    if (this.ok('missile', 0.2)) this.noise(0.25, 0.08, 4000, 600);
  }
  hit() {
    if (this.ok('hit', 0.045)) this.tone('square', 320, 140, 0.04, 0.035);
  }
  ping() {
    if (this.ok('ping', 0.08)) this.tone('triangle', 2000, 1500, 0.05, 0.035);
  }
  enemyShot() {
    if (this.ok('eshot', 0.07)) this.tone('triangle', 620, 420, 0.07, 0.03);
  }
  explode(power: number) {
    if (!this.ok(`ex${power}`, 0.05)) return;
    this.noise(0.2 + 0.2 * power, 0.14 + 0.07 * power, 2200, 70);
    this.tone('sine', 160, 40, 0.25 + 0.12 * power, 0.12 + 0.05 * power);
  }
  pickup() {
    if (!this.ok('pickup', 0.05)) return;
    [660, 880, 1320].forEach((f, i) => this.tone('square', f, f, 0.07, 0.05, i * 0.05));
  }
  medal() {
    if (this.ok('medal', 0.05)) this.tone('triangle', 1400, 2100, 0.14, 0.07);
  }
  bomb() {
    this.noise(1.5, 0.45, 3000, 40);
    this.tone('sine', 110, 28, 1.3, 0.45);
  }
  death() {
    this.noise(1.1, 0.4, 3500, 50);
    this.tone('sawtooth', 480, 40, 1, 0.12);
  }
  warning() {
    for (let i = 0; i < 3; i++) {
      this.tone('sawtooth', 440, 660, 0.4, 0.08, i * 0.9);
      this.tone('sawtooth', 660, 440, 0.4, 0.08, i * 0.9 + 0.45);
    }
  }
  oneUp() {
    [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone('square', f, f, 0.09, 0.06, i * 0.08));
  }
  warp() {
    this.tone('sawtooth', 80, 1600, 1.6, 0.08);
    this.noise(1.8, 0.12, 400, 6000);
  }
  /** The laser hums while it's firing. */
  laser(on: boolean) {
    const c = this.ctx;
    if (!c || !this.out) return;
    if (on && !this.beam) {
      const gain = c.createGain();
      gain.gain.setValueAtTime(0.0001, c.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.05, c.currentTime + 0.05);
      const oscs = [110, 221, 332].map((f, i) => {
        const o = c.createOscillator();
        o.type = i ? 'square' : 'sawtooth';
        o.frequency.value = f;
        o.connect(gain);
        o.start();
        return o;
      });
      gain.connect(this.out);
      this.beam = { oscs, gain };
    } else if (!on && this.beam) {
      const { oscs, gain } = this.beam;
      gain.gain.setTargetAtTime(0.0001, c.currentTime, 0.03);
      oscs.forEach((o) => o.stop(c.currentTime + 0.2));
      this.beam = null;
    }
  }
}
