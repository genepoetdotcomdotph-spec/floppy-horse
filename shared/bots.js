// Computer horses: they type the text at a human-ish speed and fumble now and then.
import { GETUP_MS } from './protocol.js';

export const BOT_NAMES = [
  'Hay Hay', 'Sir Gallops', 'Neigh-thaniel', 'Clip Clop', 'Mane Event', 'Trotsky', 'Hoof Hearted',
  'Seabiscuit Jr', 'Oats McGee', 'Thunderhooves', 'Lady Canter', 'Sugar Lumps', 'Dash Dobbin', 'Captain Carrot',
];
const LETTERS = 'abcdefghijklmnopqrstuvwxyz';

export function createBot(text, { rnd = Math.random, startAt = 0, name } = {}) {
  const targetWpm = 25 + rnd() * 50;
  const gap = 60000 / (targetWpm * 5);
  const nextGap = () => gap * (0.7 + rnd() * 0.6);
  const nextMistake = () => 40 + Math.floor(rnd() * 41);
  const queue = [];
  let t = startAt, i = 0, untilMistake = nextMistake(), penaltyMs = 0;
  // Build the whole schedule up front; it is small.
  while (i < text.length) {
    if (untilMistake-- <= 0 && i < text.length - 1) {
      untilMistake = nextMistake();
      let wrong = LETTERS[Math.floor(rnd() * LETTERS.length)];
      if (wrong === text[i]) wrong = wrong === 'z' ? 'q' : 'z';
      const g = nextGap(); t += g;
      queue.push({ k: wrong, t });
      const fix = 500 + rnd() * 1000; t += fix;
      queue.push({ k: 'Backspace', t });
      t += GETUP_MS;
      penaltyMs += g + fix + GETUP_MS;
      continue;
    }
    t += nextGap();
    queue.push({ k: text[i++], t });
  }
  let n = 0;
  return {
    name: name ?? BOT_NAMES[Math.floor(rnd() * BOT_NAMES.length)],
    targetWpm, penaltyMs,
    next: () => (n < queue.length ? { ...queue[n++] } : null),
    peek: () => queue[n] ?? null,
  };
}
