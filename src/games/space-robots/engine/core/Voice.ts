// Robot voice announcements using the browser's built-in speech synthesis (Web Speech API).
// Speech can't be run through Web Audio effects, so the "robot" sound comes from a very low
// pitch, a slow rate, a deep voice if one is available, and an electronic chirp first.

import { Sound } from './Sound';
import { pickRandom } from './Util';
import { Tuning } from '../Tuning';

const V = Tuning.voice;

// Each line is built from one random pick per part, so it changes slightly every time.
const MISSION_LINES = [
  ['Give up', 'Surrender', 'Resistance is futile', 'Lay down your weapons', 'Abandon hope'],
  ['feeble earthling', 'puny human', 'pathetic earthling', 'weak carbon life form', 'foolish earthling'],
  [
    'Admire the might of the space robots',
    'Behold the might of the space robots',
    'Tremble before the might of the space robots',
    'Bow before the space robot empire',
    'The space robots will crush you',
  ],
];

const BOSS_DEFEATED_LINES = [
  ['Well done, earthling', 'Impressive, human', 'You have won this battle, earthling', 'Congratulations, puny human'],
  ['but your efforts are in vain', 'but it changes nothing', 'but your victory is meaningless', 'but you have only delayed the inevitable'],
  ['There are more of us', 'Many more of us are coming', 'Our fleet is endless', 'We will return in greater numbers'],
];

let lastLine = '';
let chosenVoice: SpeechSynthesisVoice | null | undefined;

const supported = () => typeof globalThis.speechSynthesis !== 'undefined';

/** Prefer a deep-sounding English voice. Voices load asynchronously, so look them up on first use. */
function pickVoice(): SpeechSynthesisVoice | null {
  if (chosenVoice !== undefined) return chosenVoice;
  const voices = speechSynthesis.getVoices();
  if (voices.length === 0) return null; // not loaded yet; try again next time
  const english = voices.filter((v) => v.lang.startsWith('en'));
  chosenVoice =
    english.find((v) => /david|mark|george|daniel|guy|male/i.test(v.name)) ?? english[0] ?? voices[0] ?? null;
  return chosenVoice;
}

function buildLine(parts: string[][]): string {
  let line = '';
  for (let attempt = 0; attempt < 5 && (line === '' || line === lastLine); attempt++) {
    const [a, b, c] = parts.map((options) => pickRandom(options) ?? '');
    line = `${a}, ${b}. ${c}.`;
  }
  lastLine = line;
  return line;
}

function say(text: string) {
  if (!supported()) return;
  Sound.robotChirp();
  const u = new SpeechSynthesisUtterance(text);
  u.pitch = V.pitch;
  u.rate = V.rate;
  u.volume = V.volume;
  const voice = pickVoice();
  if (voice) u.voice = voice;
  // speak() queues, so a boss-defeat line finishes before the next mission's announcement.
  speechSynthesis.speak(u);
}

export const Voice = {
  missionStart: () => say(buildLine(MISSION_LINES)),
  bossDefeated: () => say(buildLine(BOSS_DEFEATED_LINES)),
  /** Stop talking (e.g. when leaving the page). */
  stop: () => {
    if (supported()) speechSynthesis.cancel();
  },
};
