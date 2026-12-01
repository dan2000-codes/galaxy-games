import * as THREE from 'three';
import { Input } from './core/Input';
import { Sound } from './core/Sound';
import { Voice } from './core/Voice';
import { hud } from './hud';
import { Starfield } from './Starfield';
import { Play } from './Play';
import type { Overlay } from './missions/Mission';

type State = 'title' | 'intro' | 'play' | 'gameover';

const HI_SCORE_KEY = 'spaceRobots.hiScore';
const INTRO_TIME = 2;
const GAME_OVER_TIME = 2;

function loadHiScore(): number {
  try {
    return Number(localStorage.getItem(HI_SCORE_KEY)) || 0;
  } catch {
    return 0;
  }
}

function saveHiScore(n: number) {
  try {
    localStorage.setItem(HI_SCORE_KEY, String(n));
  } catch {
    // Storage blocked (private window etc.). The high score just won't persist.
  }
}

export interface GameOptions {
  /** Skip the title screen. */
  autoStart?: boolean;
  /** 0-based mission to start at (for testing). */
  startIndex?: number;
}

/** Top-level state machine: Title → Intro → Play → (Intro → Play)… → Game Over → Title. */
export class Game {
  private state: State = 'title';
  private timer = 0;
  private play: Play | null = null;
  private hiScore = loadHiScore();
  private stars: Starfield;
  private readonly startIndex: number;

  constructor(private readonly scene: THREE.Scene, options: GameOptions = {}) {
    this.stars = new Starfield(scene);
    this.startIndex = options.startIndex ?? 0;
    hud.score = 0;
    hud.hiScore = this.hiScore;
    this.enterTitle();
    if (options.autoStart) this.startGame();
  }

  /** Which screen is showing (the shell keeps the title screen animating in the library preview). */
  get screen(): State {
    return this.state;
  }

  /** The current mission's extra 3D scene, if it has one. */
  get overlay(): Overlay | null {
    return this.play?.mission.overlay ?? null;
  }

  onResize(scale: number) {
    this.stars.setScale(scale);
  }

  update(dt: number) {
    this.stars.update(dt);

    switch (this.state) {
      case 'title':
        if (Input.start) this.startGame();
        break;

      case 'intro':
        this.timer -= dt;
        this.play!.updateEffects(dt);
        if (this.timer <= 0) this.setState('play');
        break;

      case 'play': {
        const play = this.play!;
        play.update(dt);
        if (play.score > this.hiScore) {
          this.hiScore = play.score;
          hud.hiScore = this.hiScore;
        }
        if (play.isGameOver) {
          this.enterGameOver();
        } else if (play.missionComplete) {
          play.nextMission();
          this.enterIntro();
        }
        break;
      }

      case 'gameover':
        this.timer -= dt;
        this.play!.updateEffects(dt);
        if (this.timer <= 0) {
          hud.showRestartPrompt = true;
          if (Input.start) this.enterTitle();
        }
        break;
    }

    Input.endStep();
  }

  dispose() {
    Voice.stop();
    this.play?.dispose();
    this.play = null;
    this.stars.dispose();
  }

  private setState(state: State) {
    this.state = state;
    hud.screen = state;
  }

  private enterTitle() {
    this.play?.dispose();
    this.play = null;
    hud.lives = null;
    this.setState('title');
  }

  private startGame() {
    this.play = new Play(this.scene, this.startIndex);
    this.enterIntro();
  }

  private enterIntro() {
    const play = this.play!;
    this.timer = INTRO_TIME;
    hud.missionLabel = play.mission.isBoss ? 'BOSS MISSION' : `MISSION ${play.missionIndex + 1}`;
    hud.missionTitle = play.mission.title;
    this.setState('intro');
    Sound.missionStart();
    Voice.missionStart();
  }

  private enterGameOver() {
    this.timer = GAME_OVER_TIME;
    saveHiScore(this.hiScore);
    hud.showRestartPrompt = false;
    this.setState('gameover');
  }
}
