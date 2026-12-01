/** Synthesised sound (WebAudio, no files): lasers, explosions, hits, engine hum, hyperspace, alerts. */

export class Audio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private hum: { osc: OscillatorNode; filter: BiquadFilterNode; gain: GainNode } | null = null;
  private muted = false;
  private enabled = false;

  /** Call when the game opens (after a click, so the browser allows audio). */
  enable() {
    this.enabled = true;
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext();
      } catch {
        return;
      }
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.8;
      this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate;
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  /** Library preview: silence everything. */
  disable() {
    this.enabled = false;
    this.setHum(0, false);
    if (this.ctx?.state === 'running') void this.ctx.suspend();
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.ctx && this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.05);
  }

  private ok() {
    return this.enabled && this.ctx && this.master && this.ctx.state === 'running' ? this.ctx : null;
  }

  private tone(type: OscillatorType, from: number, to: number, dur: number, vol: number, delay = 0) {
    const ctx = this.ok();
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, to), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master!);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private burst(dur: number, vol: number, fromHz: number, toHz: number, type: BiquadFilterType = 'lowpass') {
    const ctx = this.ok();
    if (!ctx || !this.noise) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(fromHz, t);
    f.frequency.exponentialRampToValueAtTime(toHz, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.master!);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }

  laser = () => this.tone('square', 1500, 380, 0.09, 0.035);
  pirateLaser = () => this.tone('sawtooth', 700, 220, 0.12, 0.025);
  hitPirate = () => this.tone('triangle', 900, 500, 0.05, 0.05);
  shieldHit = () => this.tone('sine', 420, 180, 0.18, 0.12);
  hullHit = () => this.burst(0.25, 0.35, 2200, 200);
  explode = (big = false) => {
    this.burst(big ? 1.6 : 0.9, big ? 0.6 : 0.45, big ? 1600 : 1200, 60);
    this.tone('sine', 120, 30, big ? 1.4 : 0.7, 0.35);
  };
  dock = () => [0, 4, 7, 12].forEach((s, i) => this.tone('triangle', 440 * 2 ** (s / 12), 440 * 2 ** (s / 12), 0.25, 0.07, i * 0.09));
  reward = () => [0, 7, 12].forEach((s, i) => this.tone('triangle', 660 * 2 ** (s / 12), 660 * 2 ** (s / 12), 0.2, 0.06, i * 0.07));
  denied = () => this.tone('square', 220, 160, 0.2, 0.05);
  alarm = () => {
    this.tone('square', 880, 880, 0.1, 0.04);
    this.tone('square', 660, 660, 0.1, 0.04, 0.14);
  };
  hyperspace = () => {
    this.burst(2.6, 0.25, 200, 6000, 'bandpass');
    this.tone('sawtooth', 60, 900, 2.2, 0.06);
  };
  arrive = () => this.burst(0.8, 0.3, 4000, 100);

  /** Continuous engine hum; pitch and brightness follow speed. */
  setHum(level: number, boosting: boolean) {
    const ctx = this.ok();
    if (!ctx) {
      if (this.hum && this.ctx) this.hum.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
      return;
    }
    if (!this.hum) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      const gain = ctx.createGain();
      gain.gain.value = 0;
      osc.connect(filter).connect(gain).connect(this.master!);
      osc.start();
      this.hum = { osc, filter, gain };
    }
    const t = ctx.currentTime;
    this.hum.osc.frequency.setTargetAtTime(42 + level * 30 + (boosting ? 25 : 0), t, 0.2);
    this.hum.filter.frequency.setTargetAtTime(160 + level * 500 + (boosting ? 900 : 0), t, 0.2);
    this.hum.gain.gain.setTargetAtTime(level > 0.01 ? 0.05 + level * 0.05 : 0.02, t, 0.2);
  }

  dispose() {
    void this.ctx?.close();
    this.ctx = null;
    this.hum = null;
  }
}
