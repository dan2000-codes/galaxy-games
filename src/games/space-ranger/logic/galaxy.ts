/**
 * The galaxy map: star systems, their planets and how safe they are. Pure and deterministic
 * (no three.js, no DOM), so it is unit-tested.
 */
import { GALAXY, SECURITY, type SecurityLevel } from '../config';
import { between, intBetween, mulberry32, pick, type Rng } from './rng';

export type PlanetKind = 'rocky' | 'ocean' | 'gas' | 'ice' | 'lava' | 'desert';

export interface PlanetInfo {
  /** Unique across the galaxy: "<systemId>:<index>". */
  id: string;
  name: string;
  kind: PlanetKind;
  radius: number;
  ringed: boolean;
  seed: number;
}

export interface StarSystem {
  id: number;
  name: string;
  /** Map position in light years. */
  x: number;
  y: number;
  security: SecurityLevel;
  star: { kind: string; color: string };
  planets: PlanetInfo[];
  description: string;
  seed: number;
}

export interface Galaxy {
  systems: StarSystem[];
  startId: number;
}

const SYLLABLES = ['ar', 'bel', 'cor', 'dra', 'el', 'fen', 'gal', 'hes', 'ion', 'ka', 'lyr', 'mo', 'nex', 'or', 'pra', 'qua', 'ri', 'sol', 'tav', 'ul', 've', 'xen', 'yra', 'zed', 'tha', 'mir', 'os', 'du'];
const SUFFIX = ['', '', '', ' Prime', ' Reach', ' Minor', ' Major', ' Drift'];
const STARS = [
  { kind: 'Yellow dwarf', color: '#ffe9a8' },
  { kind: 'Red dwarf', color: '#ff8a5c' },
  { kind: 'Orange star', color: '#ffc070' },
  { kind: 'Blue giant', color: '#9cc8ff' },
  { kind: 'White dwarf', color: '#f4f7ff' },
];
const KINDS: PlanetKind[] = ['rocky', 'ocean', 'gas', 'ice', 'lava', 'desert'];
const ECONOMY = ['Mining', 'Farming', 'Research', 'Trading', 'Frontier', 'Industrial', 'Refinery', 'Pilgrim'];
const SETTLEMENT = ['colony', 'outpost', 'hub', 'world', 'settlement', 'waystation'];
const ROMAN = ['I', 'II', 'III', 'IV'];

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function makeName(r: Rng, used: Set<string>): string {
  for (;;) {
    const n = intBetween(r, 2, 3);
    let base = '';
    for (let i = 0; i < n; i++) base += pick(r, SYLLABLES);
    const name = cap(base) + pick(r, SUFFIX);
    if (base.length <= 8 && !used.has(name)) {
      used.add(name);
      return name;
    }
  }
}

export const distance = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

/** Fuel a jump costs, in light years (one decimal place). */
export const jumpCost = (a: StarSystem, b: StarSystem) => Math.round(distance(a, b) * 10) / 10;

/** Random pirate count for a visit, within the system's security range. */
export function rollPirates(security: SecurityLevel, r: Rng = Math.random): number {
  const [lo, hi] = SECURITY[security]!.pirates;
  return intBetween(r, lo, hi);
}

/** True if every system can be reached from `startId` with jumps no longer than `range`. */
export function isConnected(g: Galaxy, range: number): boolean {
  const seen = new Set([g.startId]);
  const queue = [g.startId];
  while (queue.length) {
    const a = g.systems[queue.pop()!]!;
    for (const b of g.systems) {
      if (!seen.has(b.id) && distance(a, b) <= range) {
        seen.add(b.id);
        queue.push(b.id);
      }
    }
  }
  return seen.size === g.systems.length;
}

function tryGenerate(seed: number): Galaxy {
  const r = mulberry32(seed);
  const { width, height, minSpacing, systems: count } = GALAXY;
  // Grow outwards from the centre: each new star is within jump range of an existing one,
  // so the whole galaxy is reachable by construction.
  const centre = { x: width / 2, y: height / 2 };
  const points: { x: number; y: number }[] = [centre];
  for (let tries = 0; points.length < count && tries < 50000; tries++) {
    const from = pick(r, points);
    const angle = r() * Math.PI * 2;
    const d = between(r, minSpacing, GALAXY.connectRange * 0.95);
    const p = { x: from.x + Math.cos(angle) * d, y: from.y + Math.sin(angle) * d };
    if (p.x < 4 || p.x > width - 4 || p.y < 4 || p.y > height - 4) continue;
    if (points.every((q) => distance(p, q) >= minSpacing)) points.push(p);
  }
  const startId = 0;
  const maxD = Math.max(...points.map((p) => distance(p, points[startId]!)));

  const used = new Set<string>();
  const systems: StarSystem[] = points.map((p, id) => {
    const sysSeed = Math.floor(r() * 2 ** 31);
    const name = makeName(r, used);
    const d = distance(p, points[startId]!) / maxD;
    const security = (id === startId ? 0 : Math.max(0, Math.min(3, Math.floor(d * 4 + between(r, -0.7, 0.5))))) as SecurityLevel;
    const planets: PlanetInfo[] = Array.from({ length: intBetween(r, 1, 3) }, (_, i) => {
      const kind = pick(r, KINDS);
      return {
        id: `${id}:${i}`,
        name: `${name} ${ROMAN[i]}`,
        kind,
        radius: kind === 'gas' ? between(r, 2600, 3600) : between(r, 1000, 2000),
        ringed: kind === 'gas' ? r() < 0.6 : r() < 0.1,
        seed: Math.floor(r() * 2 ** 31),
      };
    });
    const description = `${pick(r, ECONOMY)} ${pick(r, SETTLEMENT)}. ${SECURITY[security]!.blurb}`;
    return { id, name, x: p.x, y: p.y, security, star: pick(r, STARS), planets, description, seed: sysSeed };
  });
  return { systems, startId };
}

/** The galaxy. Deterministic: tries seeds from `seed` upward until every system is reachable. */
export function generateGalaxy(seed = GALAXY.seed): Galaxy {
  for (let attempt = 0; attempt < 200; attempt++) {
    const g = tryGenerate(seed + attempt * 7919);
    if (g.systems.length === GALAXY.systems && isConnected(g, GALAXY.connectRange)) return g;
  }
  throw new Error('Could not generate a connected galaxy; adjust GALAXY in config.ts');
}
