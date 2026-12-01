/**
 * Game state + turn sequencing (swap → clear → fall → repeat while cascades occur).
 *
 * The store owns *what* happens and *when*; components only animate towards the current state.
 * Timings come from ANIM in config.ts so logic and visuals stay in sync.
 */
import { create } from 'zustand';
import { ANIM, BOARD, EXPLOSION, GEMS, JUICE, RULES, fallDurationMs } from '@/games/gem-cascade/config';
import {
  at,
  collapse,
  createBoard,
  detonate,
  findPossibleMove,
  forEachCell,
  isAdjacent,
  isSpecialSwap,
  key,
  resolveMatches,
  resolveSpecialSwap,
  shuffle,
  swap,
} from '@/games/gem-cascade/game/board';
import { buildLevel } from '@/games/gem-cascade/game/levels';
import { countIce, hitIce } from '@/games/gem-cascade/game/obstacles';
import { toWorld } from '@/games/gem-cascade/game/layout';
import type { ClearStep, ClearedTile, Grid, IceGrid, Mask, MatchGroup, Pos, Special } from '@/games/gem-cascade/game/types';
import { fx } from '@/games/gem-cascade/fx/fxBus';
import { blastPower, burstDelayMs, clearDurationMs, explosionPower, type Power } from '@/games/gem-cascade/fx/explosion';
import { sfx } from '@/games/gem-cascade/audio/sfx';
import { setMusicOn } from '@/games/gem-cascade/audio/context';
import {
  EMPTY_PROGRESS,
  type Progress,
  clearProgress,
  loadProgress,
  loadSettings,
  recordResult,
  saveProgress,
  saveSettings,
  withCurrentLevel,
} from '@/games/gem-cascade/storage/saveData';

export type Phase = 'idle' | 'busy' | 'finale' | 'won' | 'lost';

/** A cleared tile plus how violently it explodes (1–4). */
export interface ExplodingTile extends ClearedTile {
  power: Power;
}

export interface GameState {
  grid: Grid;
  mask: Mask;
  ice: IceGrid;
  iceLeft: number;
  /** Ice layers at level start (0 = this level has no ice goal). */
  iceTotal: number;
  /** Tiles that were just removed and are playing their crack-and-explode animation. */
  clearing: ExplodingTile[];
  /** Spawn row (above the board) for freshly created tiles, keyed by tile id. */
  spawnFrom: Record<number, number>;
  phase: Phase;
  selected: Pos | null;
  hint: [Pos, Pos] | null;
  level: number;
  levelName: string;
  theme: number;
  score: number;
  target: number;
  movesLeft: number;
  /** Moves the level started with (drives the music's rising pitch). */
  movesTotal: number;
  /** Latest cascade callout; `id` changes so the HUD can re-trigger its animation. */
  callout: { id: number; text: string } | null;
  muted: boolean;
  musicOn: boolean;
  /** Saved best scores, unlocked levels and the level to resume (localStorage). */
  progress: Progress;
  /** Best score for the current level before this attempt. */
  best: number;
  /** True when the level just ended with a new best score. */
  newBest: boolean;
  /** High-score panel visibility. */
  scoresOpen: boolean;

  select(pos: Pos): void;
  trySwap(a: Pos, b: Pos): Promise<void>;
  startLevel(level: number): void;
  toggleMute(): void;
  toggleMusic(): void;
  setScoresOpen(open: boolean): void;
  resetProgress(): void;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const CALLOUTS = ['', '', 'Nice!', 'Great!', 'Superb!', 'Dazzling!', 'Unstoppable!'];
const FINALE_SPECIALS: Special[] = ['lineH', 'lineV', 'bomb'];

let runToken = 0; // bumps on restart so an in-flight cascade aborts cleanly
let hintTimer: ReturnType<typeof setTimeout> | undefined;
let calloutId = 0;

function levelState(n: number, progress: Progress) {
  const lvl = buildLevel(n);
  return {
    best: progress.bests[n] ?? 0,
    newBest: false,
    grid: createBoard(lvl.mask, BOARD.kinds, Math.random, lvl.locked),
    mask: lvl.mask,
    ice: lvl.ice,
    iceLeft: countIce(lvl.ice),
    iceTotal: countIce(lvl.ice),
    level: n,
    levelName: lvl.def.name,
    theme: lvl.theme,
    target: lvl.target,
    movesLeft: lvl.def.moves,
    movesTotal: lvl.def.moves,
    score: 0,
    clearing: [],
    spawnFrom: {},
    phase: 'idle' as Phase,
    selected: null,
    hint: null,
    callout: null,
  };
}

export const useGame = create<GameState>()((set, get) => {
  const callout = (text: string) => set({ callout: { id: ++calloutId, text } });

  const scheduleHint = () => {
    clearTimeout(hintTimer);
    set({ hint: null });
    hintTimer = setTimeout(() => {
      if (get().phase === 'idle') set({ hint: findPossibleMove(get().grid) });
    }, RULES.hintDelayMs);
  };

  /**
   * Fire visual / audio effects for one clear step. Returns the points earned, the pieces with
   * their explosion power, and the step's overall power (which sets how long the clear lasts).
   */
  const presentStep = (step: ClearStep, chain: number): { points: number; exploding: ExplodingTile[]; power: Power } => {
    const groupBonus = step.groups.reduce((s, g) => s + Math.max(0, g.cells.length - 3) * RULES.bonusPerExtraGem, 0);
    const points =
      (step.cleared.length * RULES.pointsPerGem + groupBonus + step.unlocked.length * RULES.pointsPerUnlock) * chain;

    // --- explosion power: each piece gets the tier of the match it belonged to; pieces destroyed
    // by a special's blast get at least that blast's tier. The step's power is the biggest of them.
    const n = step.cleared.length;
    const groupOf = new Map<string, MatchGroup>();
    step.groups.forEach((g) => g.cells.forEach((c) => groupOf.set(key(c), g)));
    const minBlast = step.blasts.reduce<Power>((p, b) => Math.max(p, blastPower(b.special)) as Power, 1);
    const exploding: ExplodingTile[] = step.cleared.map((c) => {
      const g = groupOf.get(key(c.pos));
      const power = Math.max(g ? explosionPower(g.cells.length, n) : explosionPower(0, n), g ? 1 : minBlast) as Power;
      return { ...c, power };
    });
    const power = exploding.reduce<Power>((p, e) => Math.max(p, e.power) as Power, 1);

    // --- 1. energy links trace each matched run, lasting until the pieces burst
    for (const g of step.groups) {
      const gp = explosionPower(g.cells.length, n);
      for (const run of g.runs) {
        fx.emit({ type: 'link', points: run.cells.map(toWorld), color: GEMS[g.kind].color, power: gp, lifeMs: burstDelayMs(gp) + 120 });
      }
    }

    // --- 2. every piece cracks, then bursts into chunks + sparks (pushed away from its match's centre)
    const centreOf = (g: MatchGroup | undefined) => {
      if (!g) return undefined;
      const pts = g.cells.map(toWorld);
      return { x: pts.reduce((s, p) => s + p.x, 0) / pts.length, y: pts.reduce((s, p) => s + p.y, 0) / pts.length };
    };
    const sparkBoost = 1 + (chain - 1) * 0.3; // cascades get denser too
    exploding.forEach(({ tile, pos, power: p }, i) => {
      const { x, y } = toWorld(pos);
      const color = GEMS[tile.kind].color;
      const delayMs = burstDelayMs(p);
      fx.emit({ type: 'explode', x, y, kind: tile.kind, power: p, delayMs, from: centreOf(groupOf.get(key(pos))) });
      fx.emit({ type: 'burst', x, y, color, count: Math.round(EXPLOSION.sparks[p] * sparkBoost), speed: 3 + p, delayMs });
      if (i < JUICE.maxScoreSparks) fx.emit({ type: 'collect', x, y, color });
    });

    // --- 3. big matches: fireball + rings at the match centre, lightning for the biggest
    for (const g of step.groups) {
      const gp = explosionPower(g.cells.length, n);
      if (gp < 2) continue;
      const c = centreOf(g)!;
      fx.emit({ type: 'blast', ...c, color: GEMS[g.kind].color, power: gp, delayMs: burstDelayMs(gp) });
      fx.emit({ type: 'ripple', ...c, strength: 0.5 + gp * 0.35 });
    }
    if (power >= EXPLOSION.lightningTier) {
      const pts = exploding.map((e) => toWorld(e.pos));
      const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
      const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
      const targets = pts.sort(() => Math.random() - 0.5).slice(0, 10);
      fx.emit({ type: 'lightning', x: cx, y: cy, targets, delayMs: burstDelayMs(power) - 60 });
    }

    // --- 4. whole-screen impact (shake, zoom punch, colour fringing, slow-mo, edge flash) + boom
    const mainColor = GEMS[exploding[0]?.tile.kind ?? 0].color;
    fx.emit({ type: 'impact', power, color: mainColor, delayMs: burstDelayMs(power) });
    setTimeout(() => sfx.explode(power), burstDelayMs(power));
    for (const { pos } of step.unlocked) fx.emit({ type: 'unlock', ...toWorld(pos) });

    for (const b of step.blasts) {
      const { x, y } = toWorld(b.pos);
      const color = b.kind >= 0 ? GEMS[b.kind].color : '#c9b8ff';
      const big = b.special === 'bomb' || b.special === 'nova';
      // Lines get a beam; area blasts get a ring + screen distortion. Both push neighbours.
      if (!big) fx.emit({ type: 'beam', x, y, dir: b.special === 'lineH' ? 'h' : 'v', color });
      if (big) fx.emit({ type: 'ring', x, y, color, size: b.special === 'nova' ? 9 : 3.5 });
      if (big) fx.emit({ type: 'shockwave', x, y });
      fx.emit({ type: 'ripple', x, y, strength: big ? 1.4 : 1 });
    }
    for (const { tile, pos } of step.created) {
      const { x, y } = toWorld(pos);
      fx.emit({ type: 'create', x, y, color: GEMS[tile.kind].color, special: tile.special });
    }

    // Score popup + gentle ripple at the centre of everything cleared.
    const cells = [...step.cleared, ...step.created, ...step.unlocked];
    if (cells.length) {
      const cx = cells.reduce((s, c) => s + toWorld(c.pos).x, 0) / cells.length;
      const cy = cells.reduce((s, c) => s + toWorld(c.pos).y, 0) / cells.length;
      fx.emit({ type: 'popup', x: cx, y: cy, text: `+${points}`, color: '#fff', big: points >= 200 || power >= 3 });
      if (!step.blasts.length && power < 2) fx.emit({ type: 'ripple', x: cx, y: cy, strength: 0.5 });
    }

    // Special-gem blasts add their own shake on top of the explosion impact.
    if (step.blasts.length) fx.emit({ type: 'shake', strength: Math.min(1, step.blasts.length * 0.3) });
    fx.emit({ type: 'heat', level: chain });

    if (step.blasts.length) sfx.blast();
    else sfx.match(chain);
    if (step.created.length) sfx.special();

    if (chain >= 2) callout(CALLOUTS[Math.min(chain, CALLOUTS.length - 1)]);
    else if (EXPLOSION.callouts[power]) callout(EXPLOSION.callouts[power]);
    return { points, exploding, power };
  };

  /** Crack ice under every cell this step touched; returns bonus points. */
  const applyIce = (step: ClearStep): number => {
    const hits = [...step.cleared, ...step.created, ...step.unlocked].map((c) => c.pos);
    const { ice, cracked } = hitIce(get().ice, hits);
    if (!cracked.length) return 0;
    cracked.forEach(({ pos, remaining }) => fx.emit({ type: 'ice', ...toWorld(pos), remaining }));
    set({ ice, iceLeft: countIce(ice) });
    return cracked.length * RULES.pointsPerIce;
  };

  /** Apply clear steps repeatedly until the board settles. */
  const runCascade = async (first: ClearStep, token: number) => {
    let step: ClearStep | null = first;
    let chain = 0;
    while (step) {
      chain++;
      const shown = presentStep(step, chain);
      const points = shown.points + applyIce(step);
      set((s) => ({ grid: step!.grid, clearing: shown.exploding, score: s.score + points }));
      await sleep(clearDurationMs(shown.power)); // bigger explosions get a little longer to breathe
      if (token !== runToken) return;

      const c = collapse(step.grid, BOARD.kinds, Math.random, get().mask);
      const spawnFrom: Record<number, number> = {};
      c.spawned.forEach((s) => (spawnFrom[s.tile.id] = s.fromRow));
      set({ grid: c.grid, clearing: [], spawnFrom });
      await sleep(fallDurationMs(c.maxDrop) + ANIM.settleMs);
      if (token !== runToken) return;

      step = resolveMatches(c.grid);
    }
    fx.emit({ type: 'heat', level: 0 });
    if (!findPossibleMove(get().grid)) {
      fx.emit({ type: 'shake', strength: 0.4 });
      set({ grid: shuffle(get().grid) });
      callout('Shuffle!');
      await sleep(ANIM.swapMs * 2);
    }
  };

  /** Level won with moves to spare: turn each leftover move into a special, then set them all off. */
  const runFinale = async (token: number) => {
    set({ phase: 'finale' });
    callout('Finale!');
    await sleep(500);
    const finaleIds = new Set<number>();
    const count = Math.min(get().movesLeft, RULES.maxFinaleSpecials);
    for (let i = 0; i < count; i++) {
      const candidates: Pos[] = [];
      forEachCell(get().grid, (t, p) => t && t.special === 'none' && !t.locked && candidates.push(p));
      if (!candidates.length) break;
      const p = candidates[Math.floor(Math.random() * candidates.length)];
      const tile = at(get().grid, p)!;
      const special = FINALE_SPECIALS[Math.floor(Math.random() * FINALE_SPECIALS.length)];
      const grid = get().grid.map((r) => r.slice());
      grid[p.row][p.col] = { ...tile, special };
      finaleIds.add(tile.id);
      set((s) => ({ grid, movesLeft: s.movesLeft - 1, score: s.score + RULES.pointsPerLeftoverMove }));
      fx.emit({ type: 'create', ...toWorld(p), color: GEMS[tile.kind].color, special });
      sfx.select();
      await sleep(140);
      if (token !== runToken) return;
    }
    // Any moves beyond the cap still pay out.
    set((s) => ({ score: s.score + s.movesLeft * RULES.pointsPerLeftoverMove, movesLeft: 0 }));
    await sleep(350);
    // Fire the specials a few at a time, like a fireworks show. (Some get set off by others.)
    for (;;) {
      const live: Pos[] = [];
      forEachCell(get().grid, (t, p) => t && finaleIds.has(t.id) && t.special !== 'none' && live.push(p));
      const step = detonate(get().grid, live.slice(0, RULES.finaleBatch));
      if (!step) break;
      await runCascade(step, token);
      if (token !== runToken) return;
    }
  };

  /** Level over: record the score (and unlock the next level on a win) in localStorage. */
  const endLevel = (won: boolean) => {
    const { progress, level, score } = get();
    const result = recordResult(progress, level, score, won);
    saveProgress(result.progress);
    set({ phase: won ? 'won' : 'lost', progress: result.progress, newBest: result.newBest && score > 0 });
  };

  const finishTurn = async (token: number) => {
    const { score, target, movesLeft, iceLeft } = get();
    if (score >= target && iceLeft === 0) {
      if (movesLeft > 0) await runFinale(token);
      if (token !== runToken) return;
      endLevel(true);
      sfx.win();
    } else if (movesLeft <= 0) {
      endLevel(false);
      sfx.lose();
    } else {
      set({ phase: 'idle' });
      scheduleHint();
    }
  };

  // Restore what was saved last visit: sound settings and the level to carry on from.
  const settings = loadSettings();
  const progress = loadProgress();
  sfx.setMuted(settings.muted);
  setMusicOn(settings.musicOn);
  const persistSettings = () => saveSettings({ muted: get().muted, musicOn: get().musicOn });

  return {
    ...levelState(progress.current, progress),
    progress,
    muted: settings.muted,
    musicOn: settings.musicOn,
    scoresOpen: false,

    select(pos) {
      const { phase, selected, trySwap, grid } = get();
      if (phase !== 'idle') return;
      if (selected && isAdjacent(selected, pos)) return void trySwap(selected, pos);
      const same = selected && selected.row === pos.row && selected.col === pos.col;
      if (!same && at(grid, pos)?.locked) {
        sfx.invalid();
        return;
      }
      set({ selected: same ? null : pos });
      if (!same) sfx.select();
    },

    async trySwap(a, b) {
      const { phase, grid } = get();
      const ta = at(grid, a);
      const tb = at(grid, b);
      if (phase !== 'idle' || !isAdjacent(a, b) || !ta || !tb) return;
      if (ta.locked || tb.locked) {
        sfx.invalid();
        set({ selected: null });
        return;
      }
      const token = runToken;
      clearTimeout(hintTimer);

      const swapped = swap(grid, a, b);
      set({ phase: 'busy', selected: null, hint: null, grid: swapped });
      sfx.swap();
      await sleep(ANIM.swapMs);
      if (token !== runToken) return;

      const step = isSpecialSwap(ta, tb) ? resolveSpecialSwap(swapped, a, b) : resolveMatches(swapped, [a, b]);

      if (!step) {
        sfx.invalid();
        set({ grid });
        await sleep(ANIM.swapMs);
        if (token === runToken) set({ phase: 'idle' });
        scheduleHint();
        return;
      }

      set((s) => ({ movesLeft: s.movesLeft - 1 }));
      await runCascade(step, token);
      if (token === runToken) await finishTurn(token);
    },

    startLevel(level) {
      runToken++;
      fx.emit({ type: 'heat', level: 0 });
      const progress = withCurrentLevel(get().progress, level);
      saveProgress(progress);
      set({ ...levelState(level, progress), progress, scoresOpen: false });
      scheduleHint();
    },

    toggleMute() {
      const muted = !get().muted;
      sfx.setMuted(muted);
      set({ muted });
      persistSettings();
    },

    toggleMusic() {
      const musicOn = !get().musicOn;
      setMusicOn(musicOn);
      set({ musicOn });
      persistSettings();
    },

    setScoresOpen(open) {
      set({ scoresOpen: open });
    },

    resetProgress() {
      clearProgress();
      set({ progress: EMPTY_PROGRESS });
      get().startLevel(1);
    },
  };
});
