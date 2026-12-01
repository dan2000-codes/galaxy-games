import * as THREE from 'three';
import { Colors, Tuning, VIEW_W } from './Tuning';
import { Input } from './core/Input';
import { Sound } from './core/Sound';
import { overlaps } from './core/Collision';
import { type Entity, sweep } from './core/Entity';
import { clamp } from './core/Util';
import { hud } from './hud';
import { Player } from './entities/Player';
import { Bullet } from './entities/Bullet';
import { Explosion } from './entities/Explosion';
import { ScorePopup } from './entities/ScorePopup';
import type { Mission } from './missions/Mission';
import { WallDefense } from './missions/WallDefense';
import { SwoopSquadron } from './missions/SwoopSquadron';
import { Vortex } from './missions/Vortex';
import { CommandCarrier } from './missions/CommandCarrier';

/** The missions in play order. After the boss, the loop restarts at a higher rank. */
export const MISSIONS: ((play: Play) => Mission)[] = [
  (p) => new WallDefense(p),
  (p) => new SwoopSquadron(p),
  (p) => new Vortex(p),
  (p) => new CommandCarrier(p),
];

function createMission(index: number, play: Play): Mission {
  const make = MISSIONS[index];
  if (!make) throw new Error(`No mission at index ${index}`);
  return make(play);
}

/** One game in progress: player, shots, effects, score, lives and the current mission. */
export class Play {
  readonly player = new Player();
  score = 0;
  lives = Tuning.player.lives;
  rank = 1;
  missionIndex = 0;
  mission: Mission;

  private playerShot: Bullet | null = null;
  private enemyBullets: Bullet[] = [];
  private effects: Entity[] = []; // explosions and score popups
  private playerDead = false;
  private respawnTimer = 0;
  private nextExtraLife = Tuning.extraLifeScore;

  constructor(readonly scene: THREE.Scene, startIndex = 0) {
    scene.add(this.player.obj);
    this.missionIndex = clamp(startIndex, 0, MISSIONS.length - 1);
    this.mission = createMission(this.missionIndex, this);
    this.updateHud();
  }

  /** Difficulty multiplier for speeds and fire rates. */
  get speedMul(): number { return 1 + (this.rank - 1) * Tuning.rankSpeedBonus; }
  get enemyBulletCount(): number { return this.enemyBullets.length; }
  get playerActive(): boolean { return !this.playerDead; }
  get isGameOver(): boolean { return this.playerDead && this.lives <= 0 && this.respawnTimer <= 0; }
  get missionComplete(): boolean { return this.mission.isComplete(); }

  update(dt: number) {
    // Player: move and shoot, or wait to respawn.
    if (this.playerDead) {
      this.respawnTimer -= dt;
      if (this.respawnTimer <= 0 && this.lives > 0) this.respawn();
    } else {
      this.player.update(dt);
      if (Input.fire) this.fire();
    }

    // Player's shot.
    if (this.playerShot) {
      this.playerShot.update(dt);
      if (this.playerShot.alive && this.mission.hitByPlayerShot(this.playerShot)) this.playerShot.alive = false;
      if (!this.playerShot.alive) this.removePlayerShot();
    }

    this.mission.update(dt);

    // Enemy shots: blocked by scenery, or hit the player.
    for (const b of this.enemyBullets) {
      b.update(dt);
      if (!b.alive) continue;
      if (this.mission.blocksEnemyBullet(b)) {
        b.alive = false;
      } else if (!this.playerDead && this.player.invincible <= 0 && overlaps(b, this.player)) {
        b.alive = false;
        this.killPlayer();
      }
    }
    this.enemyBullets = sweep(this.enemyBullets);

    this.updateEffects(dt);
  }

  updateEffects(dt: number) {
    for (const e of this.effects) e.update(dt);
    this.effects = sweep(this.effects);
  }

  /** One shot on screen at a time: firing again cancels the old shot. */
  private fire() {
    this.removePlayerShot();
    const t = Tuning.playerShot;
    this.playerShot = new Bullet(this.player.x, this.player.y + 6, 0, t.speed, Colors.playerShot, t.w, t.h);
    this.scene.add(this.playerShot.obj);
    Sound.shoot();
  }

  private removePlayerShot() {
    this.playerShot?.obj.removeFromParent();
    this.playerShot = null;
  }

  /** Fire an enemy shot in direction (dirX, dirY); the default is straight down. */
  spawnEnemyBullet(x: number, y: number, dirX = 0, dirY = -1) {
    const t = Tuning.enemyShot;
    const speed = t.speed * this.speedMul;
    const len = Math.hypot(dirX, dirY) || 1;
    const b = new Bullet(x, y, (dirX / len) * speed, (dirY / len) * speed, Colors.enemyShot, t.w, t.h);
    this.enemyBullets.push(b);
    this.scene.add(b.obj);
    Sound.enemyShoot();
  }

  /** Add an already-built enemy shot (like a Fireball) to the world. */
  addEnemyBullet(b: Bullet) {
    this.enemyBullets.push(b);
    this.scene.add(b.obj);
  }

  explode(x: number, y: number, color: number, count = 10) {
    const e = new Explosion(x, y, color, count);
    this.effects.push(e);
    this.scene.add(e.obj);
  }

  /** Show a bonus score on screen briefly. */
  popup(x: number, y: number, text: string, color = 0xffffff) {
    const p = new ScorePopup(clamp(x, 18, VIEW_W - 18), y, text, color);
    this.effects.push(p);
    this.scene.add(p.obj);
  }

  addScore(points: number) {
    this.score += points;
    if (this.score >= this.nextExtraLife) {
      this.lives++;
      this.nextExtraLife += Tuning.extraLifeScore;
      Sound.extraLife();
    }
    this.updateHud();
  }

  /** force = true ignores respawn invincibility (used when robots invade). */
  killPlayer(force = false) {
    if (this.playerDead || (!force && this.player.invincible > 0)) return;
    this.explode(this.player.x, this.player.y, Colors.player, 30);
    Sound.playerDie();
    this.player.obj.visible = false;
    this.playerDead = true;
    this.lives--;
    this.respawnTimer = Tuning.player.respawnDelay;
    this.clearShots();
    this.updateHud();
  }

  private respawn() {
    this.playerDead = false;
    this.player.reset();
    this.player.invincible = Tuning.player.invincibleTime;
  }

  nextMission() {
    const beatBoss = this.mission.isBoss;
    this.mission.dispose();
    this.missionIndex = (this.missionIndex + 1) % MISSIONS.length;
    if (beatBoss) this.rank++;
    this.clearShots();
    this.mission = createMission(this.missionIndex, this);
    this.updateHud();
  }

  private clearShots() {
    this.removePlayerShot();
    for (const b of this.enemyBullets) b.alive = false;
  }

  private updateHud() {
    hud.score = this.score;
    hud.lives = this.lives;
    hud.rank = this.rank;
  }

  dispose() {
    this.mission.dispose();
    this.clearShots();
    this.enemyBullets = sweep(this.enemyBullets);
    for (const e of this.effects) e.obj.removeFromParent();
    this.player.obj.removeFromParent();
  }
}
