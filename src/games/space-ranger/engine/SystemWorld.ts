/**
 * One star system's scenery: sun, planets, station, sky. Built when you arrive, disposed when you leave.
 *
 * Layout (world units): you arrive at the origin facing -Z with the station 5,000 ahead, in orbit
 * of the main planet. Other planets are 15,000–40,000 away: worth a trip to survey.
 */
import * as THREE from 'three';
import { WORLD } from '../config';
import type { PlanetInfo, StarSystem } from '../logic/galaxy';
import { between, mulberry32 } from '../logic/rng';
import { createPlanet, createStation, createSun, type StationModel } from './models';
import { skyTexture } from './textures';

export interface PlanetBody {
  info: PlanetInfo;
  group: THREE.Group;
  pos: THREE.Vector3;
  radius: number;
}

export class SystemWorld {
  readonly group = new THREE.Group();
  readonly planets: PlanetBody[] = [];
  readonly station: StationModel;
  readonly stationPos = new THREE.Vector3(0, 0, -5000);
  /** Where to fly to dock: just in front of the bay. */
  readonly bayPos: THREE.Vector3;
  readonly sunDir: THREE.Vector3;
  readonly sky: THREE.Mesh;
  private readonly light: THREE.DirectionalLight;
  private t = 0;

  constructor(readonly system: StarSystem) {
    const r = mulberry32(system.seed);
    const starColor = new THREE.Color(system.star.color);

    this.sunDir = new THREE.Vector3(between(r, -1, 1), between(r, 0.1, 0.6), between(r, -1, 0.3)).normalize();
    const sun = createSun(starColor);
    sun.position.copy(this.sunDir).multiplyScalar(WORLD.sunDistance);
    this.group.add(sun);
    this.light = new THREE.DirectionalLight(starColor.clone().lerp(new THREE.Color(0xffffff), 0.6), 3);
    this.light.position.copy(this.sunDir);
    this.group.add(this.light, new THREE.HemisphereLight(0x8899cc, 0x110a18, 0.35));

    // Sky: tinted nebula on a huge inside-out sphere that follows the camera.
    this.sky = new THREE.Mesh(
      new THREE.SphereGeometry(150000, 32, 16),
      new THREE.MeshBasicMaterial({ map: skyTexture(system.seed, starColor), side: THREE.BackSide, depthWrite: false }),
    );
    this.sky.renderOrder = -2;
    this.group.add(this.sky);

    system.planets.forEach((info, i) => {
      const group = createPlanet(info);
      let pos: THREE.Vector3;
      if (i === 0) {
        // Main planet: behind the station, offset so the station sits against it.
        pos = this.stationPos.clone().add(new THREE.Vector3(-info.radius * 0.5, -info.radius * 0.35, -(info.radius + 2600)));
      } else {
        const a = between(r, 0, Math.PI * 2);
        const d = between(r, 15000, 40000);
        pos = new THREE.Vector3(Math.cos(a) * d, between(r, -3000, 3000), Math.sin(a) * d - 5000);
      }
      group.position.copy(pos);
      this.group.add(group);
      this.planets.push({ info, group, pos, radius: info.radius });
    });

    this.station = createStation();
    this.station.group.position.copy(this.stationPos);
    this.group.add(this.station.group);
    this.bayPos = this.stationPos.clone().add(new THREE.Vector3(0, 0, 110));
  }

  update(dt: number, camera: THREE.Camera) {
    this.t += dt;
    this.sky.position.copy(camera.position);
    this.station.spinner.rotation.z += dt * 0.08;
    this.station.lights.forEach((l, i) => (l.material.opacity = Math.sin(this.t * 3 + i) > 0.2 ? 1 : 0.15));
    for (const p of this.planets) p.group.children[0]!.rotation.y += dt * 0.004;
  }

  dispose() {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
      for (const mat of mats) {
        for (const v of Object.values(mat)) if (v instanceof THREE.Texture && v.image instanceof HTMLCanvasElement && v.image.width > 128) v.dispose();
        mat.dispose();
      }
    });
    this.group.removeFromParent();
  }
}
