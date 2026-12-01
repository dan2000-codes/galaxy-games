/**
 * The player's career: credits, location, fuel, upgrades and exploration log, plus every rule
 * that changes it (bounties, docking services, upgrades, death). Pure functions, unit-tested.
 * Each rule returns a new Pilot (never mutates) and a message for the HUD.
 */
import { PIRATE, PRICES, RANKS, SECURITY, SHIP, UPGRADES, type SecurityLevel, type UpgradeKind } from '../config';
import { distance, type Galaxy } from './galaxy';

export interface Pilot {
  v: 1;
  credits: number;
  systemId: number;
  /** Last station docked at: where you respawn. */
  homeId: number;
  fuel: number;
  hull: number;
  upgrades: Record<UpgradeKind, number>;
  visited: number[];
  surveyed: string[];
  kills: number;
  deaths: number;
}

export interface Result {
  pilot: Pilot;
  ok: boolean;
  message: string;
}

export function newPilot(startId: number): Pilot {
  return {
    v: 1,
    credits: PRICES.startCredits,
    systemId: startId,
    homeId: startId,
    fuel: UPGRADES.tank[0]!.value,
    hull: SHIP.hullMax,
    upgrades: { laser: 0, shield: 0, tank: 0 },
    visited: [startId],
    surveyed: [],
    kills: 0,
    deaths: 0,
  };
}

/** Ship numbers that follow from the installed upgrades. */
export function stats(p: Pilot) {
  return {
    laserDamage: UPGRADES.laser[p.upgrades.laser]!.value,
    shieldMax: UPGRADES.shield[p.upgrades.shield]!.value,
    tankMax: UPGRADES.tank[p.upgrades.tank]!.value,
    hullMax: SHIP.hullMax,
  };
}

export function rankFor(kills: number): string {
  let name = RANKS[0]!.name;
  for (const r of RANKS) if (kills >= r.kills) name = r.name;
  return name;
}

export const bountyFor = (security: SecurityLevel) => Math.round(PIRATE.bounty * SECURITY[security]!.bountyMult);

export function awardKill(p: Pilot, security: SecurityLevel): Result {
  const amount = bountyFor(security);
  return { pilot: { ...p, credits: p.credits + amount, kills: p.kills + 1 }, ok: true, message: `Pirate destroyed  +${amount} cr bounty` };
}

/** Bonus for wiping out every pirate in a system. */
export function awardSystemCleared(p: Pilot, security: SecurityLevel, pirates: number): Result {
  const amount = 50 * pirates * (security + 1);
  return { pilot: { ...p, credits: p.credits + amount }, ok: true, message: `System cleared of pirates  +${amount} cr` };
}

/** Arrive in a system after a jump: pay the fuel, log the visit, first-visit bonus. */
export function arrive(p: Pilot, systemId: number, fuelCost: number): Result {
  const first = !p.visited.includes(systemId);
  const pilot: Pilot = {
    ...p,
    systemId,
    fuel: Math.max(0, Math.round((p.fuel - fuelCost) * 10) / 10),
    visited: first ? [...p.visited, systemId] : p.visited,
    credits: p.credits + (first ? PRICES.discoveryBonus : 0),
  };
  return { pilot, ok: true, message: first ? `New system charted  +${PRICES.discoveryBonus} cr` : '' };
}

export function survey(p: Pilot, planetId: string, planetName: string): Result {
  if (p.surveyed.includes(planetId)) return { pilot: p, ok: false, message: '' };
  return {
    pilot: { ...p, surveyed: [...p.surveyed, planetId], credits: p.credits + PRICES.surveyBonus },
    ok: true,
    message: `${planetName} surveyed  +${PRICES.surveyBonus} cr`,
  };
}

export const refuelCost = (p: Pilot) => Math.ceil((stats(p).tankMax - p.fuel) * PRICES.fuelPerLy);
export const repairCost = (p: Pilot, hull: number) => Math.ceil((stats(p).hullMax - hull) * PRICES.repairPerPoint);

/**
 * Buy as much fuel as you can afford. If you are broke and can't reach any other system,
 * the station gives you just enough for the nearest jump so you can never get stranded.
 */
export function refuel(p: Pilot, galaxy: Galaxy): Result {
  const { tankMax } = stats(p);
  const need = tankMax - p.fuel;
  if (need <= 0.05) return { pilot: p, ok: false, message: 'Tank already full' };
  const affordable = Math.min(need, p.credits / PRICES.fuelPerLy);
  let fuel = Math.round((p.fuel + affordable) * 10) / 10;
  let credits = p.credits - Math.ceil(affordable * PRICES.fuelPerLy);
  const here = galaxy.systems[p.systemId]!;
  const nearest = Math.min(...galaxy.systems.filter((s) => s.id !== here.id).map((s) => distance(here, s)));
  if (fuel < nearest) {
    fuel = Math.min(tankMax, Math.ceil(nearest * 10) / 10);
    credits = Math.max(0, credits);
    return { pilot: { ...p, fuel, credits }, ok: true, message: 'Emergency fuel granted by the Ranger Corps' };
  }
  if (affordable <= 0) return { pilot: p, ok: false, message: 'Not enough credits' };
  return { pilot: { ...p, fuel, credits: Math.max(0, credits) }, ok: true, message: affordable < need ? 'Partly refuelled (out of credits)' : 'Refuelled' };
}

export function repair(p: Pilot, hull: number): Result {
  const { hullMax } = stats(p);
  if (hull >= hullMax) return { pilot: { ...p, hull }, ok: false, message: 'Hull already at 100%' };
  const affordable = Math.min(hullMax - hull, p.credits / PRICES.repairPerPoint);
  if (affordable < 1) return { pilot: { ...p, hull }, ok: false, message: 'Not enough credits' };
  const pts = Math.floor(affordable);
  return {
    pilot: { ...p, hull: hull + pts, credits: p.credits - pts * PRICES.repairPerPoint },
    ok: true,
    message: hull + pts >= hullMax ? 'Hull fully repaired' : 'Partly repaired (out of credits)',
  };
}

export function nextUpgrade(p: Pilot, kind: UpgradeKind) {
  return UPGRADES[kind][p.upgrades[kind] + 1] ?? null;
}

export function buyUpgrade(p: Pilot, kind: UpgradeKind): Result {
  const next = nextUpgrade(p, kind);
  if (!next) return { pilot: p, ok: false, message: 'Already fully upgraded' };
  if (p.credits < next.cost) return { pilot: p, ok: false, message: 'Not enough credits' };
  return {
    pilot: { ...p, credits: p.credits - next.cost, upgrades: { ...p.upgrades, [kind]: p.upgrades[kind] + 1 } },
    ok: true,
    message: `${next.name} installed`,
  };
}

/** Ship destroyed: insurance rebuilds it at your last station, minus an excess. */
export function respawn(p: Pilot): Result {
  const lost = Math.round(p.credits * PRICES.deathPenalty);
  return {
    pilot: { ...p, credits: p.credits - lost, systemId: p.homeId, fuel: stats(p).tankMax, hull: SHIP.hullMax, deaths: p.deaths + 1 },
    ok: true,
    message: `Insurance rebuilt your ship  −${lost} cr excess`,
  };
}

const isNum = (v: unknown, min = 0) => typeof v === 'number' && Number.isFinite(v) && v >= min;

/** Validate saved data; anything odd → null (the caller starts a new career). */
export function sanitizePilot(raw: unknown, galaxy: Galaxy): Pilot | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const n = galaxy.systems.length;
  const sys = (v: unknown) => Number.isInteger(v) && (v as number) >= 0 && (v as number) < n;
  const up = r.upgrades as Record<string, unknown> | undefined;
  const lvl = (k: UpgradeKind) => up && Number.isInteger(up[k]) && (up[k] as number) >= 0 && (up[k] as number) < UPGRADES[k].length;
  if (r.v !== 1 || !isNum(r.credits) || !sys(r.systemId) || !sys(r.homeId) || !isNum(r.fuel) || !isNum(r.hull, 1)) return null;
  if (!lvl('laser') || !lvl('shield') || !lvl('tank') || !isNum(r.kills) || !isNum(r.deaths)) return null;
  if (!Array.isArray(r.visited) || !r.visited.every(sys) || !Array.isArray(r.surveyed) || !r.surveyed.every((s) => typeof s === 'string')) return null;
  const p = r as unknown as Pilot;
  const s = stats(p);
  return {
    v: 1,
    credits: Math.floor(p.credits),
    systemId: p.systemId,
    homeId: p.homeId,
    fuel: Math.min(p.fuel, s.tankMax),
    hull: Math.min(p.hull, s.hullMax),
    upgrades: { laser: p.upgrades.laser, shield: p.upgrades.shield, tank: p.upgrades.tank },
    visited: [...new Set(p.visited)],
    surveyed: [...new Set(p.surveyed)],
    kills: Math.floor(p.kills),
    deaths: Math.floor(p.deaths),
  };
}
