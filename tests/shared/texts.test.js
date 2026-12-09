import { TEXTS, pickText } from '../../shared/texts.js';

const LEN = { easy: [90, 140], medium: [90, 140], hard: [110, 160] };

test.each(['easy', 'medium', 'hard'])('%s has 40+ texts of the right length and characters', (d) => {
  const list = TEXTS[d];
  expect(list.length).toBeGreaterThanOrEqual(40);
  expect(new Set(list).size).toBe(list.length);
  for (const t of list) {
    expect(t.length, t).toBeGreaterThanOrEqual(LEN[d][0]);
    expect(t.length, t).toBeLessThanOrEqual(LEN[d][1]);
    expect(t, t).toMatch(/^[\x20-\x7e]+$/);
    expect(t, t).not.toMatch(/ {2}|^ | $/);
    if (d === 'easy') expect(t, t).toMatch(/^[a-z ]+$/);
    if (d === 'hard') {
      expect(t, t).toMatch(/[0-9]/);
      expect(t, t).toMatch(/[A-Z]/);
      expect(t, t).toMatch(/[.,!?;:'"-]/);
    }
  }
});

test('pickText uses the random source', () => {
  expect(pickText('easy', () => 0)).toBe(TEXTS.easy[0]);
  expect(pickText('hard', () => 0.9999)).toBe(TEXTS.hard[TEXTS.hard.length - 1]);
});

test('pickText rejects unknown difficulties', () => {
  expect(() => pickText('insane')).toThrow();
});
