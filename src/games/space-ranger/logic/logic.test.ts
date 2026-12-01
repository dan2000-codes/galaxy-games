import { describe, expect, it } from 'vitest';
import { GALAXY, PRICES, SECURITY, UPGRADES, type SecurityLevel } from '../config';
import { distance, generateGalaxy, isConnected, jumpCost, rollPirates } from './galaxy';
import { arrive, awardKill, buyUpgrade, newPilot, refuel, repair, respawn, sanitizePilot, stats, survey } from './pilot';
import { mulberry32 } from './rng';

const galaxy = generateGalaxy();

describe('galaxy', () => {
  it('is deterministic', () => {
    expect(generateGalaxy()).toEqual(galaxy);
  });

  it('has the configured number of uniquely named systems, spaced apart', () => {
    expect(galaxy.systems).toHaveLength(GALAXY.systems);
    expect(new Set(galaxy.systems.map((s) => s.name)).size).toBe(GALAXY.systems);
    for (const a of galaxy.systems)
      for (const b of galaxy.systems) if (a !== b) expect(distance(a, b)).toBeGreaterThanOrEqual(GALAXY.minSpacing);
  });

  it('can reach every system from the start with the starting fuel tank', () => {
    expect(isConnected(galaxy, UPGRADES.tank[0]!.value)).toBe(true);
  });

  it('starts in a secure system and has every security level', () => {
    expect(galaxy.systems[galaxy.startId]!.security).toBe(0);
    expect(new Set(galaxy.systems.map((s) => s.security))).toEqual(new Set([0, 1, 2, 3]));
  });

  it('gives every system 1-3 planets with unique ids', () => {
    const ids = galaxy.systems.flatMap((s) => s.planets.map((p) => p.id));
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of galaxy.systems) expect(s.planets.length).toBeGreaterThanOrEqual(1);
  });

  it('jump cost is the distance', () => {
    const [a, b] = galaxy.systems;
    expect(jumpCost(a!, b!)).toBeCloseTo(distance(a!, b!), 1);
  });
});

describe('pirates per system', () => {
  it('stay within the range for each security level, and less safe means more pirates', () => {
    const r = mulberry32(1);
    const avg: number[] = [];
    for (const sec of [0, 1, 2, 3] as SecurityLevel[]) {
      const [lo, hi] = SECURITY[sec]!.pirates;
      let sum = 0;
      for (let i = 0; i < 400; i++) {
        const n = rollPirates(sec, r);
        expect(n).toBeGreaterThanOrEqual(lo);
        expect(n).toBeLessThanOrEqual(hi);
        sum += n;
      }
      avg.push(sum / 400);
    }
    for (let i = 1; i < avg.length; i++) expect(avg[i]!).toBeGreaterThan(avg[i - 1]!);
  });

  it('pays bigger bounties in more dangerous systems', () => {
    const p = newPilot(0);
    const safe = awardKill(p, 0).pilot.credits - p.credits;
    const anarchy = awardKill(p, 3).pilot.credits - p.credits;
    expect(anarchy).toBeGreaterThan(safe);
  });
});

describe('pilot', () => {
  const p = newPilot(galaxy.startId);

  it('arriving pays fuel, logs the visit and pays a discovery bonus once', () => {
    const first = arrive(p, 5, 6.2).pilot;
    expect(first.fuel).toBeCloseTo(p.fuel - 6.2);
    expect(first.visited).toContain(5);
    expect(first.credits).toBe(p.credits + PRICES.discoveryBonus);
    expect(arrive(first, 5, 1).pilot.credits).toBe(first.credits);
  });

  it('surveys each planet once', () => {
    const a = survey(p, '3:1', 'X').pilot;
    expect(a.credits).toBe(p.credits + PRICES.surveyBonus);
    expect(survey(a, '3:1', 'X').ok).toBe(false);
  });

  it('refuels as far as credits allow', () => {
    const low = { ...p, fuel: 2, credits: 50 };
    const r = refuel(low, galaxy).pilot;
    expect(r.credits).toBeGreaterThanOrEqual(0);
    expect(r.fuel).toBeGreaterThan(2);
    expect(r.fuel).toBeLessThanOrEqual(stats(p).tankMax);
  });

  it('never strands a broke pilot', () => {
    const broke = { ...p, fuel: 0, credits: 0 };
    const r = refuel(broke, galaxy);
    expect(r.ok).toBe(true);
    const here = galaxy.systems[p.systemId]!;
    const nearest = Math.min(...galaxy.systems.filter((s) => s !== here).map((s) => distance(here, s)));
    expect(r.pilot.fuel).toBeGreaterThanOrEqual(nearest);
  });

  it('repairs and upgrades cost credits', () => {
    expect(repair({ ...p, credits: 1000 }, 50).pilot.hull).toBe(100);
    expect(buyUpgrade({ ...p, credits: 0 }, 'laser').ok).toBe(false);
    const bought = buyUpgrade({ ...p, credits: 5000 }, 'laser').pilot;
    expect(bought.upgrades.laser).toBe(1);
    expect(stats(bought).laserDamage).toBe(UPGRADES.laser[1]!.value);
  });

  it('respawns at home with a credit penalty', () => {
    const r = respawn({ ...p, systemId: 9, homeId: 4, credits: 1000, fuel: 0 }).pilot;
    expect(r.systemId).toBe(4);
    expect(r.credits).toBe(750);
    expect(r.fuel).toBe(stats(p).tankMax);
  });

  it('accepts its own saves and rejects bad data', () => {
    expect(sanitizePilot(JSON.parse(JSON.stringify(p)), galaxy)).toEqual(p);
    expect(sanitizePilot(null, galaxy)).toBeNull();
    expect(sanitizePilot({ ...p, systemId: 999 }, galaxy)).toBeNull();
    expect(sanitizePilot({ ...p, upgrades: { laser: 9, shield: 0, tank: 0 } }, galaxy)).toBeNull();
  });
});
