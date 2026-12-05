/**
 * Space Ranger's engine: owns the three.js renderer and runs the game.
 *
 *   title ──launch──▶ flight ◀──undock── docked
 *                      │  ▲                ▲
 *            jump (map)│  │arrive          │dock (F near the bay)
 *                      ▼  │                │
 *                    hyperspace         flight
 *   flight ──hull 0──▶ dead ──respawn──▶ docked (at your last station)
 *
 * The React UI reads state from the zustand store (store.ts) and calls the public methods below.
 */
import * as THREE from 'three';
import { PIRATE, SECURITY, SHIP, WORLD, type UpgradeKind } from '../config';
import { generateGalaxy, jumpCost, rollPirates, type Galaxy } from '../logic/galaxy';
import * as rules from '../logic/pilot';
import type { Pilot, Result } from '../logic/pilot';
import { between } from '../logic/rng';
import { loadPilot, loadSettings, savePilot, saveSettings } from '../logic/saveData';
import { useRanger, type Screen } from '../store';
import { Audio } from './audio';
import { Dust, Explosions, Lasers, Tunnel, segmentDistSq, type Bolt } from './effects';
import { Pirate, PlayerShip, forwardOf, leadPoint } from './entities';
import { Input } from './Input';
import { createStars } from './models';
import { Overlay, type Contact } from './Overlay';
import { SystemWorld } from './SystemWorld';

const HYPER_TIME = 2.6;
const CAM_OFFSET = new THREE.Vector3(0, 7.5, 34);
const DEADZONE = 0.06;

const stick = (v: number) => {
  const a = Math.abs(v);
  if (a < DEADZONE) return 0;
  return Math.sign(v) * Math.min(1, ((a - DEADZONE) / (0.8 - DEADZONE)) ** 1.3);
};

export class Engine {
  readonly galaxy: Galaxy = generateGalaxy();
  private pilot: Pilot;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(65, 1, 0.5, 400000);
  private readonly stars = createStars();
  private readonly player = new PlayerShip();
  private readonly lasers = new Lasers();
  private readonly explosions = new Explosions();
  private readonly dust = new Dust();
  private readonly tunnel = new Tunnel();
  private readonly overlay: Overlay;
  private readonly input: Input;
  private touchLayout = false;
  private readonly audio = new Audio();
  private world: SystemWorld;
  private pirates: Pirate[] = [];
  private piratesTotal = 0;
  private piratesSpawned = false;
  private target: Pirate | null = null;
  private screen: Screen = 'title';
  private active = false;
  private visible = true;
  private frame = 0;
  private last = performance.now();
  private time = 0;
  private hudTimer = 0;
  private hitFlash = 0;
  private hyper = { t: 0, to: 0, swapped: false };
  private deadTimer = 0;
  private alarmTimer = 0;
  private readonly camQuat = new THREE.Quaternion();
  private readonly ro: ResizeObserver;

  constructor(
    private readonly root: HTMLElement,
    canvas: HTMLCanvasElement,
    overlayCanvas: HTMLCanvasElement,
  ) {
    const saved = loadPilot(this.galaxy);
    this.pilot = saved ?? rules.newPilot(this.galaxy.startId);
    const settings = loadSettings();
    this.audio.setMuted(settings.muted);
    useRanger.setState({ pilot: this.pilot, hasSave: !!saved, screen: 'title', muted: settings.muted, mapOpen: false, helpOpen: false });

    // Logarithmic depth: planets 40,000 away and ships 20 away in one scene without z-fighting.
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, logarithmicDepthBuffer: true });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.overlay = new Overlay(overlayCanvas);
    this.input = new Input(root, canvas);

    this.scene.add(this.camera, this.stars, this.player.group, this.lasers.group, this.explosions.group, this.dust.points);
    this.camera.add(this.tunnel.lines);
    this.world = this.buildWorld(this.pilot.systemId);
    this.placeForTitle();

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(root);
    this.resize();
    this.frame = requestAnimationFrame(this.loop);
  }

  // ------------------------------------------------------------------ public API (called by the UI)

  /** The game is open (true) or a library preview (false). */
  setActive(on: boolean) {
    if (on === this.active) return;
    this.active = on;
    if (on) {
      this.input.attach();
      this.audio.enable();
    } else {
      this.input.detach();
      this.audio.disable();
      if (this.screen !== 'title') savePilot(this.pilot);
    }
  }

  /** false while another game covers this one: skip updating and rendering. */
  setVisible(v: boolean) {
    this.visible = v;
  }

  /** On-screen touch controls are showing (moves the radar out of their way). */
  setTouchLayout(on: boolean) {
    this.touchLayout = on;
  }

  /** On-screen touch controls: steer (x, y in -1..1, right / down positive). */
  touchStick(x: number, y: number) {
    this.input.setStick(x, y);
  }

  /** On-screen touch controls: hold / release a key (e.g. 'Space' to fire, 'KeyT' for next target). */
  touchKey(code: string, down: boolean) {
    this.input.setVirtualKey(code, down);
  }

  /** Title screen → start (continuing the saved career, or a new one). */
  launch(newCareer: boolean) {
    if (this.screen !== 'title') return;
    if (newCareer) {
      this.setPilot(rules.newPilot(this.galaxy.startId));
      this.world.dispose();
      this.world = this.buildWorld(this.pilot.systemId);
    }
    useRanger.setState({ hasSave: true });
    this.player.hull = this.pilot.hull;
    this.player.shield = rules.stats(this.pilot).shieldMax;
    this.undock();
    const sys = this.system();
    this.say(`Welcome, Ranger. You are at ${sys.name} station.`, 'info');
  }

  undock() {
    if (this.screen !== 'docked' && this.screen !== 'title') return;
    const p = this.player;
    p.group.visible = true;
    p.alive = true;
    p.pos.copy(this.world.bayPos).add(new THREE.Vector3(0, 0, 60));
    p.quat.setFromEuler(new THREE.Euler(0, Math.PI, 0)); // nose toward +Z: away from the station
    p.vel.set(0, 0, 0);
    p.throttle = 0.35;
    this.camQuat.copy(p.quat);
    if (!this.piratesSpawned) this.spawnPirates(this.world.bayPos.clone().add(new THREE.Vector3(0, 0, 2500)));
    this.setScreen('flight');
    this.input.centreMouse();
    blurFocus();
  }

  dock() {
    if (this.screen !== 'flight' || !this.dockable()) return;
    this.player.vel.set(0, 0, 0);
    this.player.shield = rules.stats(this.pilot).shieldMax;
    this.setPilot({ ...this.pilot, hull: this.player.hull, homeId: this.pilot.systemId });
    this.lasers.clear();
    this.audio.dock();
    this.setScreen('docked');
    this.say(`Docked at ${this.system().name} station. Your ship will be rebuilt here if destroyed.`, 'good');
  }

  /** Why a jump to `id` isn't possible right now, or null if it is. */
  jumpBlocker(id: number): string | null {
    if (id === this.pilot.systemId) return 'You are here';
    if (this.screen !== 'flight' && this.screen !== 'docked') return 'Not now';
    const cost = jumpCost(this.system(), this.galaxy.systems[id]!);
    if (cost > rules.stats(this.pilot).tankMax) return 'Out of range: needs a bigger fuel tank';
    if (cost > this.pilot.fuel) return 'Not enough fuel: refuel at a station';
    if (this.screen === 'flight' && this.massLocked()) return 'Mass-locked: hostiles nearby';
    return null;
  }

  jump(id: number) {
    const blocked = this.jumpBlocker(id);
    if (blocked) {
      this.audio.denied();
      this.say(blocked, 'bad');
      return;
    }
    if (this.screen === 'docked') this.undock();
    this.hyper = { t: 0, to: id, swapped: false };
    useRanger.setState({ mapOpen: false });
    this.audio.hyperspace();
    this.setScreen('hyperspace');
  }

  refuel() {
    this.apply(rules.refuel(this.pilot, this.galaxy));
  }
  repair() {
    const r = rules.repair(this.pilot, this.player.hull);
    this.apply(r);
    this.player.hull = this.pilot.hull;
  }
  upgrade(kind: UpgradeKind) {
    const r = rules.buyUpgrade(this.pilot, kind);
    this.apply(r);
    if (r.ok && kind === 'shield') this.player.shield = rules.stats(this.pilot).shieldMax;
  }

  respawn() {
    if (this.screen !== 'dead') return;
    const r = rules.respawn(this.pilot);
    this.setPilot(r.pilot);
    this.world.dispose();
    this.world = this.buildWorld(this.pilot.systemId);
    this.clearCombat();
    this.player.hull = this.pilot.hull;
    this.player.shield = rules.stats(this.pilot).shieldMax;
    this.player.alive = true;
    this.player.group.visible = false;
    this.setScreen('docked');
    this.say(r.message, 'info');
  }

  toggleMute() {
    const muted = !useRanger.getState().muted;
    this.audio.setMuted(muted);
    saveSettings({ muted });
    useRanger.setState({ muted });
  }

  /** Stop the loop and free the GPU and audio resources (the game is unmounting). */
  dispose() {
    cancelAnimationFrame(this.frame);
    this.ro.disconnect();
    this.setActive(false);
    this.audio.dispose();
    this.world.dispose();
    this.renderer.dispose();
  }

  // ------------------------------------------------------------------ loop

  private loop = (now: number) => {
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.frame = requestAnimationFrame(this.loop);
    if (!this.visible) return;
    this.time += dt;
    const ui = useRanger.getState();
    // While it's a library preview, only the title screen keeps moving; a game in progress freezes.
    const running = this.active || this.screen === 'title';
    const paused = ui.mapOpen || ui.helpOpen;
    if (running) this.update(dt, paused);
    this.renderer.render(this.scene, this.camera);
  };

  private update(dt: number, paused: boolean) {
    if (this.active) this.handleKeys();
    switch (this.screen) {
      case 'title':
        this.orbitCamera(this.player.pos, 46, 12, 0.12);
        this.overlay.clear();
        break;
      case 'docked':
        this.orbitCamera(this.world.stationPos, 900, 200, 0.05);
        this.overlay.clear();
        break;
      case 'flight':
        if (!paused) this.updateFlight(dt);
        else this.chaseCamera(dt);
        break;
      case 'hyperspace':
        this.updateHyperspace(dt);
        break;
      case 'dead':
        this.deadTimer += dt;
        this.camera.position.addScaledVector(this.player.vel, dt * 0.2);
        this.overlay.clear();
        break;
    }
    if (!paused || this.screen !== 'flight') this.explosions.update(dt);
    this.world.update(dt, this.camera);
    this.stars.position.copy(this.camera.position);
    this.dust.update(this.player.pos);
    this.audio.setHum(this.screen === 'flight' && !paused ? this.player.throttle : 0, this.player.boosting);

    this.hudTimer -= dt;
    if (this.hudTimer <= 0) {
      this.hudTimer = 0.1;
      this.pushHud();
    }
  }

  private handleKeys() {
    const i = this.input;
    const ui = useRanger.getState();
    if (i.consume('KeyM') && (this.screen === 'flight' || this.screen === 'docked')) ui.setMapOpen(!ui.mapOpen);
    if (i.consume('KeyH')) ui.setHelpOpen(!ui.helpOpen);
    if (i.consume('KeyT')) this.cycleTarget();
    if (i.consume('KeyF')) this.dock();
    if (i.consume('Enter') && this.screen === 'title') this.launch(false);
    i.endFrame();
  }

  private updateFlight(dt: number) {
    const p = this.player;
    const i = this.input;
    const stats = rules.stats(this.pilot);

    // ---- player
    const pitch = -stick(i.mouse.y) + (i.isDown('ArrowUp') ? 1 : 0) - (i.isDown('ArrowDown') ? 1 : 0);
    const yaw = -stick(i.mouse.x) + (i.isDown('ArrowLeft') ? 1 : 0) - (i.isDown('ArrowRight') ? 1 : 0);
    const roll = (i.isDown('KeyA', 'KeyQ') ? 1 : 0) - (i.isDown('KeyD', 'KeyE') ? 1 : 0);
    const throttle = (i.isDown('KeyW') ? 1 : 0) - (i.isDown('KeyS') ? 1 : 0);
    const clampS = (v: number) => Math.max(-1, Math.min(1, v));
    p.update(dt, { pitch: clampS(pitch), yaw: clampS(yaw), roll }, throttle, i.isDown('ShiftLeft', 'ShiftRight'), stats.shieldMax);
    this.collide(dt);

    // ---- weapons
    if (!this.target?.alive) this.target = this.pickTarget();
    const lead = this.target ? leadPoint(p.pos, this.target.pos, this.target.vel, SHIP.laserSpeed) : null;
    if ((i.mouseDown || i.isDown('Space')) && p.fireCooldown <= 0) {
      p.fireCooldown = SHIP.laserCooldown;
      p.gunSide *= -1;
      const gun = new THREE.Vector3(p.gunSide * 4.3, -0.1, -2).applyQuaternion(p.quat).add(p.pos);
      const dir = forwardOf(p.quat);
      if (lead) {
        const toLead = lead.clone().sub(gun).normalize();
        if (dir.angleTo(toLead) < SHIP.aimAssist) dir.copy(toLead);
      }
      this.lasers.fire(gun, dir, SHIP.laserSpeed, SHIP.laserLife, 'player', stats.laserDamage);
      this.audio.laser();
    }

    // ---- pirates
    for (const pirate of this.pirates) {
      pirate.update(dt, p, (from, dir) => {
        this.lasers.fire(from, dir, PIRATE.laserSpeed, 2, 'pirate', PIRATE.laserDamage);
        if (from.distanceTo(p.pos) < 2500) this.audio.pirateLaser();
      });
    }
    this.lasers.update(dt, this.boltHit);

    // ---- world interactions
    this.checkSurvey();
    if (p.hull <= 0) this.die();
    this.hitFlash = Math.max(0, this.hitFlash - dt * 2.5);
    if (p.shield <= 0 && p.alive) {
      this.alarmTimer -= dt;
      if (this.alarmTimer <= 0) {
        this.alarmTimer = 1.2;
        this.audio.alarm();
      }
    }

    this.chaseCamera(dt);
    this.drawOverlay(lead);
  }

  private boltHit = (b: Bolt): boolean => {
    if (b.owner === 'player') {
      for (const pirate of this.pirates) {
        if (pirate.alive && segmentDistSq(b.prev, b.mesh.position, pirate.pos) < PIRATE.radius ** 2) {
          pirate.hit(b.damage);
          this.explosions.spawn(b.mesh.position, 0x7dfcff, 0.25, 14);
          this.audio.hitPirate();
          if (!pirate.alive) this.killPirate(pirate);
          return true;
        }
      }
      return false;
    }
    const p = this.player;
    if (p.alive && segmentDistSq(b.prev, b.mesh.position, p.pos) < SHIP.radius ** 2) {
      const hull = p.damage(b.damage);
      this.hitFlash = Math.min(1, this.hitFlash + (hull ? 0.7 : 0.3));
      if (hull) this.audio.hullHit();
      else this.audio.shieldHit();
      return true;
    }
    return false;
  };

  private killPirate(pirate: Pirate) {
    this.explosions.spawn(pirate.pos, 0xffa040, 1.4, 120, pirate.vel);
    this.explosions.spawn(pirate.pos, 0xff4020, 0.8, 60, pirate.vel);
    this.audio.explode();
    pirate.group.removeFromParent();
    this.pirates = this.pirates.filter((x) => x !== pirate);
    if (this.target === pirate) this.target = null;
    const sec = this.system().security;
    this.apply(rules.awardKill(this.pilot, sec), 'good');
    if (this.pirates.length === 0 && this.piratesTotal > 0) {
      this.apply(rules.awardSystemCleared(this.pilot, sec, this.piratesTotal), 'good');
      this.audio.reward();
    }
  }

  /** Bump off planets and the station hub; scraping a planet hurts. */
  private collide(dt: number) {
    const p = this.player;
    const push = (centre: THREE.Vector3, r: number, hurt: number) => {
      const d = p.pos.distanceTo(centre);
      if (d >= r) return;
      const n = p.pos.clone().sub(centre).normalize();
      p.pos.copy(centre).addScaledVector(n, r);
      const into = p.vel.dot(n);
      if (into < 0) {
        p.vel.addScaledVector(n, -into * 1.6);
        if (hurt) {
          p.damage(Math.abs(into) * hurt);
          this.hitFlash = 1;
          this.audio.hullHit();
        }
      }
    };
    for (const planet of this.world.planets) push(planet.pos, planet.radius + 25, 0.15);
    push(this.world.stationPos, 95, 0.05);
    void dt;
  }

  private checkSurvey() {
    for (const planet of this.world.planets) {
      if (this.pilot.surveyed.includes(planet.info.id)) continue;
      if (this.player.pos.distanceTo(planet.pos) < planet.radius + WORLD.surveyRange) {
        const r = rules.survey(this.pilot, planet.info.id, planet.info.name);
        if (r.ok) {
          this.apply(r, 'good');
          this.audio.reward();
        }
      }
    }
  }

  private die() {
    const p = this.player;
    p.alive = false;
    p.group.visible = false;
    this.explosions.spawn(p.pos, 0xffc060, 2.4, 200, p.vel);
    this.explosions.spawn(p.pos, 0x7dfcff, 1.2, 80, p.vel);
    this.audio.explode(true);
    this.deadTimer = 0;
    this.overlay.clear();
    this.setScreen('dead');
  }

  private updateHyperspace(dt: number) {
    const h = this.hyper;
    h.t += dt;
    const t = Math.min(1, h.t / HYPER_TIME);
    this.tunnel.update(dt, t);
    this.camera.fov = 65 + Math.sin(Math.PI * t) * 35;
    this.camera.updateProjectionMatrix();
    // Swap systems at the brightest moment, hidden by the flash.
    if (!h.swapped && t > 0.5) {
      h.swapped = true;
      const from = this.system();
      const to = this.galaxy.systems[h.to]!;
      const r = rules.arrive(this.pilot, to.id, jumpCost(from, to));
      this.setPilot(r.pilot);
      this.world.dispose();
      this.world = this.buildWorld(to.id);
      this.clearCombat();
      const p = this.player;
      p.pos.set(0, 0, 0);
      p.quat.identity();
      p.vel.set(0, 0, -SHIP.maxSpeed * 0.5);
      this.camQuat.copy(p.quat);
      if (r.message) this.say(r.message, 'good');
    }
    const p = this.player;
    p.pos.addScaledVector(p.vel, dt);
    this.chaseCamera(dt);
    this.overlay.clear();
    const flash = Math.max(0, 1 - Math.abs(t - 0.5) * 6);
    if (flash > 0) this.overlay.flash(flash);
    if (t >= 1) {
      this.camera.fov = 65;
      this.camera.updateProjectionMatrix();
      this.tunnel.update(0, 1);
      this.audio.arrive();
      this.spawnPirates(new THREE.Vector3(0, 0, -2500));
      const sys = this.system();
      const sec = SECURITY[sys.security]!;
      this.say(`${sys.name}: ${sec.name}. ${this.piratesTotal ? `${this.piratesTotal} pirate contact${this.piratesTotal > 1 ? 's' : ''}` : 'No pirates detected'}`, this.piratesTotal > 3 ? 'bad' : 'info');
      this.setScreen('flight');
      this.input.centreMouse();
    }
  }

  // ------------------------------------------------------------------ helpers

  private buildWorld(systemId: number) {
    const w = new SystemWorld(this.galaxy.systems[systemId]!);
    this.scene.add(w.group);
    this.piratesSpawned = false;
    return w;
  }

  private placeForTitle() {
    const p = this.player;
    p.pos.copy(this.world.bayPos).add(new THREE.Vector3(160, 40, 700));
    p.quat.setFromEuler(new THREE.Euler(0.05, Math.PI * 0.85, 0.15));
    p.vel.set(0, 0, 0);
    p.throttle = 0.2;
    p.update(0, { pitch: 0, yaw: 0, roll: 0 }, 0, false, 1);
  }

  /** Pirates for this visit: most near `ahead` (where you're heading), some lurking by planets/the station. */
  private spawnPirates(ahead: THREE.Vector3) {
    const sys = this.system();
    const count = rollPirates(sys.security);
    const hull = SECURITY[sys.security]!.pirateHull;
    for (let n = 0; n < count; n++) {
      let pos: THREE.Vector3;
      if (n < Math.ceil(count * 0.6)) {
        pos = ahead.clone().add(new THREE.Vector3().randomDirection().multiplyScalar(between(Math.random, 800, 2200)));
      } else {
        const planet = this.world.planets[Math.floor(Math.random() * this.world.planets.length)]!;
        pos = planet.pos.clone().add(new THREE.Vector3().randomDirection().multiplyScalar(planet.radius + 1500));
      }
      const pirate = new Pirate(pos, hull);
      this.pirates.push(pirate);
      this.scene.add(pirate.group);
    }
    this.piratesTotal = count;
    this.piratesSpawned = true;
  }

  private clearCombat() {
    for (const pirate of this.pirates) pirate.group.removeFromParent();
    this.pirates = [];
    this.target = null;
    this.lasers.clear();
    this.explosions.clear();
  }

  /** Nearest pirate, preferring ones in front of you. */
  private pickTarget(): Pirate | null {
    const fwd = forwardOf(this.player.quat);
    let best: Pirate | null = null;
    let bestScore = Infinity;
    for (const pirate of this.pirates) {
      const to = pirate.pos.clone().sub(this.player.pos);
      const d = to.length();
      if (d > WORLD.radarRange * 1.5) continue;
      const score = d * (2 - fwd.dot(to.normalize()));
      if (score < bestScore) {
        bestScore = score;
        best = pirate;
      }
    }
    return best;
  }

  private cycleTarget() {
    if (!this.pirates.length) return;
    const sorted = [...this.pirates].sort((a, b) => a.pos.distanceTo(this.player.pos) - b.pos.distanceTo(this.player.pos));
    const i = this.target ? sorted.indexOf(this.target) : -1;
    this.target = sorted[(i + 1) % sorted.length] ?? null;
  }

  private massLocked() {
    return this.pirates.some((p) => p.pos.distanceTo(this.player.pos) < WORLD.massLock);
  }

  private dockable() {
    return this.player.alive && this.player.pos.distanceTo(this.world.bayPos) < WORLD.dockRange && this.player.speed < WORLD.dockSpeed;
  }

  private system() {
    return this.galaxy.systems[this.pilot.systemId]!;
  }

  private chaseCamera(dt: number) {
    const p = this.player;
    this.camQuat.slerp(p.quat, 1 - Math.exp(-7 * dt));
    this.camera.quaternion.copy(this.camQuat);
    this.camera.position.copy(CAM_OFFSET).applyQuaternion(this.camQuat).add(p.pos);
    const fov = p.boosting ? 78 : 65;
    if (this.screen === 'flight' && Math.abs(this.camera.fov - fov) > 0.1) {
      this.camera.fov += (fov - this.camera.fov) * (1 - Math.exp(-4 * dt));
      this.camera.updateProjectionMatrix();
    }
    this.camera.updateMatrixWorld();
  }

  private orbitCamera(centre: THREE.Vector3, radius: number, height: number, speed: number) {
    const a = this.time * speed + 0.6;
    this.camera.position.set(centre.x + Math.cos(a) * radius, centre.y + height, centre.z + Math.sin(a) * radius);
    this.camera.lookAt(centre);
    this.camera.updateMatrixWorld();
  }

  private drawOverlay(lead: THREE.Vector3 | null) {
    const contacts: Contact[] = this.pirates.map((p) => ({ pos: p.pos, kind: 'pirate', label: p.name, health: Math.max(0, p.hull / p.hullMax), targeted: p === this.target }));
    contacts.push({ pos: this.world.stationPos, kind: 'station', label: 'STATION' });
    for (const planet of this.world.planets) {
      const surveyed = this.pilot.surveyed.includes(planet.info.id);
      contacts.push({ pos: planet.pos, kind: 'planet', label: surveyed ? planet.info.name : `${planet.info.name} · survey`, radius: planet.radius });
    }
    this.overlay.draw({
      camera: this.camera,
      shipPos: this.player.pos,
      shipQuat: this.player.quat,
      contacts,
      lead: this.target ? lead : null,
      steer: this.input.mouse,
      hitFlash: this.hitFlash,
      radarTop: this.touchLayout,
    });
  }

  private pushHud() {
    const p = this.player;
    const stats = rules.stats(this.pilot);
    useRanger.setState({
      hud: {
        speed: Math.round(p.speed),
        throttle: p.throttle,
        boosting: p.boosting,
        shield: p.shield,
        shieldMax: stats.shieldMax,
        hull: p.hull,
        hullMax: stats.hullMax,
        fuel: this.pilot.fuel,
        fuelMax: stats.tankMax,
        pirates: this.pirates.length,
        piratesTotal: this.piratesTotal,
        massLocked: this.screen === 'flight' && this.massLocked(),
        dockable: this.screen === 'flight' && this.dockable(),
      },
    });
  }

  private setScreen(screen: Screen) {
    this.screen = screen;
    useRanger.setState({ screen, mapOpen: false });
    this.pushHud();
  }

  private setPilot(p: Pilot) {
    this.pilot = p;
    savePilot(p);
    useRanger.setState({ pilot: p });
  }

  private apply(r: Result, tone: 'good' | 'info' | 'bad' = r.ok ? 'good' : 'bad') {
    if (r.pilot !== this.pilot) this.setPilot(r.pilot);
    if (!r.ok) this.audio.denied();
    this.say(r.message, tone);
  }

  private say(text: string, tone: 'good' | 'info' | 'bad') {
    useRanger.getState().pushMessage(text, tone);
  }

  private resize() {
    const w = this.root.clientWidth || 1;
    const h = this.root.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.overlay.resize(w, h, Math.min(2, window.devicePixelRatio || 1));
  }
}

/** Stop Space from re-clicking the button that was just used (e.g. Launch). */
function blurFocus() {
  const el = document.activeElement as HTMLElement | null;
  el?.blur?.();
}
