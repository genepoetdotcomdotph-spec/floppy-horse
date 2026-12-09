import { wpm, accuracy, looksPasted } from '../../shared/stats.js';

test('wpm', () => expect(wpm(250, 60000)).toBe(50));
test('wpm of zero time is 0', () => expect(wpm(10, 0)).toBe(0));
test('accuracy', () => { expect(accuracy(9, 10)).toBe(0.9); expect(accuracy(0, 0)).toBe(1); });
test('looksPasted flags 8 keys within 120 ms, not steady 150 WPM typing', () => {
  expect(looksPasted([0, 10, 20, 30, 40, 50, 60, 70])).toBe(true);
  expect(looksPasted(Array.from({ length: 50 }, (_, i) => i * 80))).toBe(false);
  expect(looksPasted([0, 1, 2])).toBe(false);
});
