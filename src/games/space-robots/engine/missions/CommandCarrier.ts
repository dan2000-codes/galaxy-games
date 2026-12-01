import { Mission } from './Mission';
import type { Play } from '../Play';
import type { Bullet } from '../entities/Bullet';
import { Carrier } from '../entities/Carrier';
import { Fireball } from '../entities/Fireball';
import { Sound } from '../core/Sound';
import { Voice } from '../core/Voice';
import { between, pickRandom } from '../core/Util';
import { Colors, Tuning, VIEW_W } from '../Tuning';

const T = Tuning.carrier;
const EXPLOSION_COLORS = [Colors.carrierCore, Colors.carrierCoreInner, Colors.shield, Colors.carrierHull];

/**
 * Boss mission. The carrier sways across the top firing spreads of shots at the player.
 * Its core is guarded by a spinning shield ring: shoot through a gap (or make one) to hit it.
 */
export class CommandCarrier extends Mission {
  readonly title = 'COMMAND CARRIER';
  override readonly isBoss = true;

  private carrier: Carrier;
  private time = 0;
  private fireTimer = 3;
  private fireballTimer = 1.5;
  private followUpTimer = 0; // > 0 while the second fireball of a pair is waiting
  private dying = false;
  private deathTimer = 0;
  private boomTimer = 0;

  constructor(play: Play) {
    super(play);
    this.carrier = new Carrier(VIEW_W / 2, T.y, T.coreHp + T.hpPerRank * (play.rank - 1));
    this.carrier.spin = T.spin * play.speedMul;
    play.scene.add(this.carrier.obj);
  }

  update(dt: number) {
    this.time += dt;
    const c = this.carrier;

    if (this.dying) {
      // A chain of explosions across the wreck.
      this.deathTimer -= dt;
      this.boomTimer -= dt;
      if (this.boomTimer <= 0) {
        this.boomTimer = 0.12;
        this.play.explode(c.x + between(-45, 45), c.y + between(-20, 20), pickRandom(EXPLOSION_COLORS) ?? 0xffffff, 14);
        Sound.hit();
      }
      return;
    }

    c.x = VIEW_W / 2 + Math.sin(this.time * T.swaySpeed) * T.swayAmp;
    c.update(dt);

    this.fireTimer -= dt;
    if (this.fireTimer <= 0) {
      this.fireTimer = T.fireInterval / this.play.speedMul;
      this.fireSpread();
    }

    // Fireballs come in pairs: one, then another shortly after.
    this.fireballTimer -= dt;
    if (this.fireballTimer <= 0) {
      this.fireballTimer = T.fireballInterval / this.play.speedMul;
      this.fireFireball();
      this.followUpTimer = T.fireballGap;
    }
    if (this.followUpTimer > 0) {
      this.followUpTimer -= dt;
      if (this.followUpTimer <= 0) this.fireFireball();
    }
  }

  /** A fireball aimed at where the player is right now. Move, and it misses. */
  private fireFireball() {
    const c = this.carrier;
    const p = this.play.player;
    const startY = c.y - 12;
    const dx = p.x - c.x;
    const dy = p.y - startY;
    const len = Math.hypot(dx, dy) || 1;
    const speed = T.fireballSpeed * this.play.speedMul;
    this.play.addEnemyBullet(new Fireball(c.x, startY, (dx / len) * speed, (dy / len) * speed));
    Sound.fireball();
  }

  /** A fan of shots centered on the player. */
  private fireSpread() {
    const c = this.carrier;
    const p = this.play.player;
    const count = T.spreadShots + Math.min(2, this.play.rank - 1);
    const aim = Math.atan2(p.y - c.y, p.x - c.x);
    for (let i = 0; i < count; i++) {
      const angle = aim + (i - (count - 1) / 2) * T.spreadAngle;
      this.play.spawnEnemyBullet(c.x, c.y - 10, Math.cos(angle), Math.sin(angle));
    }
  }

  hitByPlayerShot(shot: Bullet): boolean {
    if (this.dying) return false;
    switch (this.carrier.hitTest(shot)) {
      case 'shield':
        this.play.addScore(T.segmentPoints);
        this.play.explode(shot.x, shot.y, Colors.shield, 5);
        Sound.shieldHit();
        return true;
      case 'innerShield':
        this.play.addScore(T.segmentPoints);
        this.play.explode(shot.x, shot.y, Colors.carrierCore, 5);
        Sound.shieldHit();
        return true;
      case 'hull':
        this.play.explode(shot.x, shot.y + 3, Colors.carrierHull, 3);
        Sound.shieldHit();
        return true;
      case 'core':
        if (this.carrier.hp <= 0) this.destroyCarrier();
        else Sound.bossHit();
        return true;
      default:
        return false;
    }
  }

  private destroyCarrier() {
    const c = this.carrier;
    this.dying = true;
    this.deathTimer = T.deathTime;
    c.obj.visible = false;
    this.play.explode(c.x, c.y, Colors.carrierCore, 40);
    this.play.addScore(T.points);
    this.play.popup(c.x, c.y, String(T.points), Colors.carrierCoreInner);
    Sound.bossDie();
    Voice.bossDefeated();
  }

  isComplete(): boolean {
    return this.dying && this.deathTimer <= 0;
  }

  dispose() {
    this.carrier.obj.removeFromParent();
  }
}
