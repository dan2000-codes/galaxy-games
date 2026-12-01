/** localStorage persistence for Space Ranger. Never throws: without storage the game just forgets. */
import type { Galaxy } from './galaxy';
import { sanitizePilot, type Pilot } from './pilot';

const PILOT_KEY = 'space-ranger:pilot.v1';
const SETTINGS_KEY = 'space-ranger:settings.v1';

function read(key: string): unknown {
  try {
    const text = localStorage.getItem(key);
    return text == null ? null : JSON.parse(text);
  } catch {
    return null;
  }
}
function write(key: string, value: unknown) {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage blocked or full: carry on without saving
  }
}

export const loadPilot = (galaxy: Galaxy): Pilot | null => sanitizePilot(read(PILOT_KEY), galaxy);
export const savePilot = (p: Pilot | null) => write(PILOT_KEY, p);

export interface Settings {
  muted: boolean;
}
export function loadSettings(): Settings {
  const raw = read(SETTINGS_KEY) as Partial<Settings> | null;
  return { muted: raw?.muted === true };
}
export const saveSettings = (s: Settings) => write(SETTINGS_KEY, s);
