/**
 * Deep-space ambience, synthesised live (no audio files):
 *
 *   drone  – stacked sines/triangles on A (root, fifth, octave) through a resonant low-pass whose
 *            cutoff drifts on a very slow LFO, so the tone breathes
 *   wind   – looping noise through a band-pass that sweeps slowly ("solar wind")
 *   pings  – sparse, high pentatonic sine blips and gliding "radio signals", drenched in reverb
 *
 * `setHeat(0..1)` opens the filters during cascades so the whole bed swells with the action.
 */
import { AMBIENCE } from '@/games/gem-cascade/config';
import { getAudio } from './context';

const PING_NOTES = [0, 3, 5, 7, 10, 12, 15, 19]; // A minor pentatonic, two octaves

class Ambience {
  private playing = false;
  private armed = false;
  private out: GainNode | null = null;
  private droneFilter: BiquadFilterNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private reverb: ConvolverNode | null = null;
  private pingTimer: ReturnType<typeof setTimeout> | undefined;
  private heat = 0;

  arm() {
    this.armed = true;
  }

  get state() {
    return { playing: this.playing, heat: this.heat };
  }

  start() {
    if (this.playing || !this.armed) return;
    const a = getAudio();
    if (!a) return;
    if (!this.out) this.build();
    this.playing = true;
    this.out!.gain.cancelScheduledValues(a.ctx.currentTime);
    this.out!.gain.setTargetAtTime(AMBIENCE.volume, a.ctx.currentTime, 1.5); // slow fade-in
    this.schedulePing();
  }

  stop() {
    if (!this.playing) return;
    this.playing = false;
    clearTimeout(this.pingTimer);
    const a = getAudio();
    if (a && this.out) this.out.gain.setTargetAtTime(0, a.ctx.currentTime, 0.8);
  }

  setHeat(h: number) {
    this.heat = Math.min(1, Math.max(0, h));
    const a = getAudio();
    if (!a || !this.droneFilter || !this.windFilter) return;
    const t = a.ctx.currentTime;
    this.droneFilter.frequency.setTargetAtTime(260 + this.heat * 900, t, this.heat > 0 ? 0.3 : 2);
    this.windFilter.Q.setTargetAtTime(1.2 + this.heat * 4, t, 0.5);
  }

  // ---------------------------------------------------------------- graph

  private build() {
    const { ctx, musicBus } = getAudio()!;
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    // Shares the music bus, so the 🎵 button switches the drone on/off together with the music.
    this.out.connect(musicBus);

    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this.impulse(AMBIENCE.reverbSeconds);
    const wet = ctx.createGain();
    wet.gain.value = 0.9;
    this.reverb.connect(wet).connect(this.out);

    // --- drone
    this.droneFilter = ctx.createBiquadFilter();
    this.droneFilter.type = 'lowpass';
    this.droneFilter.frequency.value = 260;
    this.droneFilter.Q.value = 6;
    const droneGain = ctx.createGain();
    droneGain.gain.value = 0.09;
    this.droneFilter.connect(droneGain);
    droneGain.connect(this.out);
    droneGain.connect(this.reverb);

    const root = AMBIENCE.droneRoot;
    const voices: [OscillatorType, number, number][] = [
      ['sine', root, 0],
      ['sine', root * 1.5, 4], // fifth
      ['triangle', root * 2, -6], // octave
      ['sine', root * 3, 7],
      ['triangle', root * 4.02, 0], // slightly sharp → slow beating shimmer
    ];
    for (const [type, freq, detune] of voices) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = freq;
      o.detune.value = detune;
      o.connect(this.droneFilter);
      o.start();
    }
    this.lfo(0.035, 160, this.droneFilter.frequency); // the drone "breathes"
    this.lfo(0.06, 0.025, droneGain.gain);

    // --- solar wind
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer(4);
    noise.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 600;
    this.windFilter.Q.value = 1.2;
    const windGain = ctx.createGain();
    windGain.gain.value = 0.035;
    noise.connect(this.windFilter).connect(windGain);
    windGain.connect(this.out);
    windGain.connect(this.reverb);
    noise.start();
    this.lfo(0.021, 420, this.windFilter.frequency);
    this.lfo(0.047, 0.015, windGain.gain);
  }

  /** Slow sine modulation of an AudioParam around its current value. */
  private lfo(rate: number, depth: number, param: AudioParam) {
    const { ctx } = getAudio()!;
    const o = ctx.createOscillator();
    o.frequency.value = rate;
    const g = ctx.createGain();
    g.gain.value = depth;
    o.connect(g).connect(param);
    o.start(ctx.currentTime + Math.random() * 3);
  }

  private noiseBuffer(seconds: number) {
    const { ctx } = getAudio()!;
    const buf = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  /** Synthetic reverb impulse: stereo noise with an exponential decay. */
  private impulse(seconds: number) {
    const { ctx } = getAudio()!;
    const len = ctx.sampleRate * seconds;
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    }
    return buf;
  }

  // ---------------------------------------------------------------- pings

  private schedulePing() {
    const wait = AMBIENCE.pingEvery * (0.4 + Math.random() * 1.2) * 1000;
    this.pingTimer = setTimeout(() => {
      if (!this.playing) return;
      if (Math.random() < 0.7) this.ping();
      else this.signal();
      this.schedulePing();
    }, wait);
  }

  /** A soft, distant bell-like blip (sometimes a quick echo pair). */
  private ping() {
    const { ctx } = getAudio()!;
    const t = ctx.currentTime;
    const note = PING_NOTES[Math.floor(Math.random() * PING_NOTES.length)];
    const freq = 880 * Math.pow(2, note / 12);
    const repeats = Math.random() < 0.35 ? 2 : 1;
    for (let r = 0; r < repeats; r++) {
      const at = t + r * 0.22;
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(0.03 / (r + 1), at + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 1.8);
      o.connect(g);
      g.connect(this.reverb!);
      g.connect(this.out!);
      o.start(at);
      o.stop(at + 2);
    }
  }

  /** A gliding, warbling "transmission" far away. */
  private signal() {
    const { ctx } = getAudio()!;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sine';
    const from = 600 + Math.random() * 600;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(from * (Math.random() < 0.5 ? 1.5 : 0.66), t + 2.2);
    const vib = ctx.createOscillator();
    vib.frequency.value = 6 + Math.random() * 4;
    const vibDepth = ctx.createGain();
    vibDepth.gain.value = 12;
    vib.connect(vibDepth).connect(o.frequency);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.012, t + 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2.4);
    o.connect(g);
    g.connect(this.reverb!);
    o.start(t);
    vib.start(t);
    o.stop(t + 2.5);
    vib.stop(t + 2.5);
  }
}

export const ambience = new Ambience();
