import { createTyping } from '../../shared/typing.js';

test('correct letters advance progress', () => {
  const ty = createTyping('abcd');
  expect(ty.key('a', 0)).toBe('correct');
  expect(ty.progress()).toBe(25);
});

test('a wrong letter flops; more letters only add red letters', () => {
  const ty = createTyping('abcd');
  ty.key('a', 0);
  expect(ty.key('x', 10)).toBe('wrong');
  expect(ty.phase).toBe('flopped');
  expect(ty.key('b', 20)).toBe('wrong');
  expect(ty.wrong).toBe('xb');
  expect(ty.correct).toBe(1);
  expect(ty.flops).toBe(1);
});

test('each red letter needs a Backspace; with a get-up delay the last one starts it', () => {
  const ty = createTyping('abcd', { getUpMs: 1200 });
  ty.key('x', 0); ty.key('y', 5);
  expect(ty.key('Backspace', 10)).toBe('wrong');
  expect(ty.key('Backspace', 20)).toBe('fixed');
  expect(ty.phase).toBe('rising');
  expect(ty.riseUntil).toBe(1220);
  expect(ty.key('a', 1000)).toBe('ignored');
  expect(ty.keystrokes).toBe(2);
  expect(ty.key('a', 1220)).toBe('correct');
  expect(ty.phase).toBe('ok');
});

test('Backspace on clean text does nothing', () => {
  const ty = createTyping('abcd'); ty.key('a', 0);
  expect(ty.key('Backspace', 5)).toBe('ignored');
  expect(ty.correct).toBe(1);
});

test('the last correct letter finishes; later keys are ignored', () => {
  const ty = createTyping('ab'); ty.key('a', 0);
  expect(ty.key('b', 5)).toBe('finished');
  expect(ty.phase).toBe('done');
  expect(ty.progress()).toBe(100);
  expect(ty.key('c', 6)).toBe('ignored');
});

test('case matters: Caps Lock typos are typos', () => {
  expect(createTyping('Ab').key('a', 0)).toBe('wrong');
});

test('accuracy counts every character keystroke, not Backspace', () => {
  const ty = createTyping('ab');
  ty.key('x', 0); ty.key('Backspace', 1); ty.key('a', 2000); ty.key('b', 2001);
  expect(ty.keystrokes).toBe(3);
  expect(ty.correctKeystrokes).toBe(2);
  expect(ty.charTimes).toEqual([0, 2000, 2001]);
});

test('multi-character keys other than Backspace are ignored', () => {
  const ty = createTyping('ab');
  expect(ty.key('Shift', 0)).toBe('ignored');
  expect(ty.keystrokes).toBe(0);
});

test('update moves rising to ok once the time has passed', () => {
  const ty = createTyping('ab', { getUpMs: 1200 });
  ty.key('x', 0); ty.key('Backspace', 100);
  ty.update(1299); expect(ty.phase).toBe('rising');
  ty.update(1300); expect(ty.phase).toBe('ok');
});

test('custom get-up time', () => {
  const ty = createTyping('ab', { getUpMs: 500 });
  ty.key('x', 0); ty.key('Backspace', 0);
  expect(ty.riseUntil).toBe(500);
});

test('by default the horse is up at once: the next key counts straight after the last Backspace', () => {
  const ty = createTyping('abc');
  ty.key('a', 0); ty.key('x', 10); ty.key('y', 20);
  expect(ty.phase).toBe('flopped');
  expect(ty.key('Backspace', 30)).toBe('wrong');
  expect(ty.key('Backspace', 40)).toBe('fixed');
  expect(ty.phase).toBe('ok');
  expect(ty.key('b', 41)).toBe('correct');
  expect(ty.correct).toBe(2);
});
