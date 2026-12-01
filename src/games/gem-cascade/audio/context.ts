/**
 * One shared WebAudio graph for sound effects and music:
 *
 *   sfx ─────────────────────────┐
 *   music + ambience → musicBus ─┴→ master → speakers
 *
 * 🎵 toggles musicBus (music + space drone); 🔊 mutes master (everything).
 *
 * Browsers only allow audio after a user gesture; `unlockAudio()` is called on the first tap/click.
 */
export interface AudioGraph {
  ctx: AudioContext;
  master: GainNode;
  musicBus: GainNode;
}

let graph: AudioGraph | null = null;
let muted = false;
let musicOn = true;

export function getAudio(): AudioGraph | null {
  if (typeof window === 'undefined') return null;
  if (!graph) {
    const ctx = new AudioContext();
    const master = ctx.createGain();
    master.gain.value = muted ? 0 : 1;
    master.connect(ctx.destination);
    const musicBus = ctx.createGain();
    musicBus.gain.value = musicOn ? 1 : 0;
    musicBus.connect(master);
    graph = { ctx, master, musicBus };
  }
  if (graph.ctx.state === 'suspended') void graph.ctx.resume();
  return graph;
}

export const unlockAudio = () => void getAudio();

export function setMuted(m: boolean) {
  muted = m;
  graph?.master.gain.setTargetAtTime(m ? 0 : 1, graph.ctx.currentTime, 0.05);
}
export const isMuted = () => muted;

export function setMusicOn(on: boolean) {
  musicOn = on;
  graph?.musicBus.gain.setTargetAtTime(on ? 1 : 0, graph.ctx.currentTime, 0.3);
}
export const isMusicOn = () => musicOn;
