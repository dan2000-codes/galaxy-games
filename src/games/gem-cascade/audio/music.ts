/**
 * Generative background music – synthesised live with WebAudio, no audio files.
 *
 * A gentle A-minor loop (Am – F – C – G) with four voices:
 *   pad (soft detuned saws) · arpeggio pluck (with echo) · sine bass · crystal bell
 *
 * `setPressure(p)` (0 = level start, 1 = out of moves) raises the key and the tempo.
 * Changes are applied at the start of each bar so the music never jumps mid-phrase.
 *
 * Scheduling uses the standard "look-ahead" pattern: a 25 ms timer queues notes slightly ahead
 * of time on the precise AudioContext clock, so timing stays tight even if the main thread stutters.
 */
import { MUSIC } from '@/games/gem-cascade/config';
import { getAudio } from './context';

/** Chords relative to A: root offset + chord tones. */
const PROGRESSION = [
  { root: 0, tones: [0, 3, 7] }, // Am
  { root: -4, tones: [0, 4, 7] }, // F
  { root: 3, tones: [0, 4, 7] }, // C
  { root: -2, tones: [0, 4, 7] }, // G
];
/** Arpeggio pattern over one bar of 8th notes (indexes into chord tones; 3+ = up an octave). */
const ARP = [0, 1, 2, 3, 2, 1, 2, 4];
const STEPS_PER_BAR = 16; // 16th notes
const A3 = 220;
const hz = (semi: number) => A3 * Math.pow(2, semi / 12);

class Music {
  private playing = false;
  private armed = false;
  private timer: ReturnType<typeof setInterval> | undefined;
  private nextTime = 0;
  private step = 0;

  private pressure = 0;
  private urgent = false;
  private transpose = 0;
  private bpm: number = MUSIC.bpm;

  private out: GainNode | null = null;
  private echo: GainNode | null = null;
  private noise: AudioBuffer | null = null;

  /** Call from a user gesture – browsers block audio until then. */
  arm() {
    this.armed = true;
  }

  start() {
    if (this.playing || !this.armed) return;
    const a = getAudio();
    if (!a) return;
    this.ensureGraph();
    const { ctx } = a;
    this.out!.gain.cancelScheduledValues(ctx.currentTime);
    this.out!.gain.setTargetAtTime(MUSIC.volume, ctx.currentTime, 0.4);
    this.playing = true;
    this.step = 0;
    this.nextTime = ctx.currentTime + 0.1;
    this.applyPressure();
    this.timer = setInterval(() => this.tick(), 25);
  }

  stop() {
    if (!this.playing) return;
    this.playing = false;
    clearInterval(this.timer);
    const a = getAudio();
    if (a && this.out) this.out.gain.setTargetAtTime(0, a.ctx.currentTime, 0.25);
  }

  /** 0 = plenty of moves, 1 = none left. `urgent` = the final few moves. */
  setPressure(p: number, urgent: boolean) {
    this.pressure = Math.min(1, Math.max(0, p));
    this.urgent = urgent;
  }

  /** Current state, for debugging / tests. */
  get state() {
    return { playing: this.playing, transpose: this.transpose, bpm: Math.round(this.bpm), urgent: this.urgent };
  }

  // ---------------------------------------------------------------- internals

  private applyPressure() {
    this.transpose = Math.round(this.pressure * MUSIC.maxTranspose);
    this.bpm = MUSIC.bpm + (MUSIC.maxBpm - MUSIC.bpm) * this.pressure * this.pressure;
  }

  private ensureGraph() {
    if (this.out) return;
    const { ctx, musicBus } = getAudio()!;
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.out.connect(musicBus);

    // Echo send for the pluck and bell: delay with feedback, filtered so repeats get darker.
    const delay = ctx.createDelay(1);
    delay.delayTime.value = 0.32;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.32;
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 2200;
    this.echo = ctx.createGain();
    this.echo.gain.value = 0.3;
    this.echo.connect(delay);
    delay.connect(tone).connect(feedback).connect(delay);
    tone.connect(this.out);

    // Short noise burst for the hi-hat.
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 0.06, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }

  private tick() {
    const a = getAudio();
    if (!a || !this.playing) return;
    while (this.nextTime < a.ctx.currentTime + 0.12) {
      this.schedule(this.step, this.nextTime);
      this.nextTime += 60 / this.bpm / 4;
      this.step = (this.step + 1) % (STEPS_PER_BAR * PROGRESSION.length);
    }
  }

  private schedule(step: number, t: number) {
    const s = step % STEPS_PER_BAR;
    if (s === 0) this.applyPressure(); // key / tempo only change on the downbeat
    const chord = PROGRESSION[Math.floor(step / STEPS_PER_BAR)];
    const base = chord.root + this.transpose;
    const tone = (i: number) => base + chord.tones[i % 3] + 12 * Math.floor(i / 3);
    const sixteenth = 60 / this.bpm / 4;

    if (s === 0) {
      this.pad(chord.tones.map((n) => base + n), t, sixteenth * STEPS_PER_BAR);
      this.bell(tone(2) + 12, t);
    }
    if (s === 0 || s === 8 || s === 14) this.bass(base - 12, t, s === 14 ? 0.07 : 0.13);
    // 8th-note arpeggio normally; 16ths when urgent.
    if (s % 2 === 0) this.pluck(tone(ARP[s / 2]) + 12, t);
    else if (this.urgent) this.pluck(tone(ARP[(s - 1) / 2] + 1) + 12, t, 0.035);
    if (this.urgent && s % 4 === 2) this.hat(t);
  }

  // ---------------------------------------------------------------- voices

  private env(t: number, peak: number, attack: number, decay: number): GainNode {
    const { ctx } = getAudio()!;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    return g;
  }

  private osc(type: OscillatorType, freq: number, t: number, dur: number, dest: AudioNode, detune = 0) {
    const { ctx } = getAudio()!;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    o.detune.value = detune;
    o.connect(dest);
    o.start(t);
    o.stop(t + dur + 0.1);
  }

  private pad(notes: number[], t: number, barDur: number) {
    const { ctx } = getAudio()!;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 700;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.022, t + 0.5);
    g.gain.setValueAtTime(0.022, t + barDur - 0.2);
    g.gain.linearRampToValueAtTime(0.0001, t + barDur + 0.4);
    filter.connect(g).connect(this.out!);
    for (const n of notes) {
      this.osc('sawtooth', hz(n), t, barDur + 0.4, filter, -7);
      this.osc('sawtooth', hz(n), t, barDur + 0.4, filter, 7);
    }
  }

  private pluck(note: number, t: number, level = 0.055) {
    const { ctx } = getAudio()!;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 2800;
    const g = this.env(t, level, 0.005, 0.32);
    filter.connect(g);
    g.connect(this.out!);
    g.connect(this.echo!);
    this.osc('triangle', hz(note), t, 0.4, filter);
  }

  private bass(note: number, t: number, level: number) {
    const g = this.env(t, level, 0.01, 0.5);
    g.connect(this.out!);
    this.osc('sine', hz(note), t, 0.55, g);
  }

  private bell(note: number, t: number) {
    const g = this.env(t, 0.03, 0.005, 1.6);
    const g2 = this.env(t, 0.01, 0.005, 0.7);
    g.connect(this.out!);
    g.connect(this.echo!);
    g2.connect(this.out!);
    this.osc('sine', hz(note), t, 1.7, g);
    this.osc('sine', hz(note) * 2.76, t, 0.8, g2); // inharmonic partial = bell-like shimmer
  }

  private hat(t: number) {
    const { ctx } = getAudio()!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 7000;
    const g = this.env(t, 0.03, 0.002, 0.05);
    src.connect(hp).connect(g).connect(this.out!);
    src.start(t);
  }
}

export const music = new Music();
