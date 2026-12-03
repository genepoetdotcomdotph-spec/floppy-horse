import { createBot, BOT_NAMES } from '../../shared/bots.js';
import { createTyping } from '../../shared/typing.js';
import { looksPasted } from '../../shared/stats.js';
import { mulberry32 } from '../helpers/gait.js';
import { TEXTS } from '../../shared/texts.js';

const TEXT = TEXTS.medium[0];

function run(seed, text = TEXT) {
  const bot = createBot(text, { rnd: mulberry32(seed) });
  const ty = createTyping(text);
  const results = [];
  let last = 0, k;
  while ((k = bot.next())) {
    expect(k.t).toBeGreaterThanOrEqual(last);
    last = k.t;
    results.push(ty.key(k.k, k.t));
  }
  return { bot, ty, results, last };
}

test('bot names include the house favourites', () => {
  expect(BOT_NAMES.length).toBeGreaterThanOrEqual(12);
  for (const n of ['Hay Hay', 'Sir Gallops', 'Neigh-thaniel']) expect(BOT_NAMES).toContain(n);
});

test('a bot finishes its text at about its target speed', () => {
  for (let seed = 1; seed <= 10; seed++) {
    const { bot, ty, last } = run(seed);
    expect(ty.phase).toBe('done');
    expect(bot.targetWpm).toBeGreaterThanOrEqual(25);
    expect(bot.targetWpm).toBeLessThanOrEqual(75);
    // remove time spent on mistakes and getting up, then compare speed
    const clean = last - bot.penaltyMs;
    const speed = (TEXT.length / 5) / (clean / 60000);
    expect(speed / bot.targetWpm).toBeGreaterThan(0.85);
    expect(speed / bot.targetWpm).toBeLessThan(1.15);
  }
});

test('a bot makes between 1 and 4 mistakes on a ~100-letter text', () => {
  for (let seed = 1; seed <= 10; seed++) {
    const { ty } = run(seed);
    expect(ty.flops).toBeGreaterThanOrEqual(1);
    expect(ty.flops).toBeLessThanOrEqual(4);
  }
});

test('bot keys never land inside its own get-up', () => {
  for (let seed = 1; seed <= 10; seed++) expect(run(seed).results).not.toContain('ignored');
});

test('bots never look pasted', () => {
  for (let seed = 1; seed <= 20; seed++) expect(looksPasted(run(seed).ty.charTimes)).toBe(false);
});

test('same seed, same keystrokes; startAt shifts them', () => {
  const a = createBot(TEXT, { rnd: mulberry32(3) }), b = createBot(TEXT, { rnd: mulberry32(3) });
  const c = createBot(TEXT, { rnd: mulberry32(3), startAt: 1000 });
  for (let i = 0; i < 30; i++) {
    const x = a.next(), y = b.next(), z = c.next();
    expect(x).toEqual(y);
    expect(z.t).toBeCloseTo(x.t + 1000, 6);
  }
  expect(a.name).toBe(b.name);
});
