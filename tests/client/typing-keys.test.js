import { attachTypingKeys } from '../../client/input/typing-keys.js';

function setup() {
  const target = new EventTarget();
  const got = [];
  const detach = attachTypingKeys(target, (k) => got.push(k));
  const press = (key, extra = {}) => {
    const e = new Event('keydown', { cancelable: true });
    Object.assign(e, { key, repeat: false, ctrlKey: false, metaKey: false, altKey: false, isComposing: false, keyCode: 65, ...extra });
    target.dispatchEvent(e);
    return e;
  };
  return { got, press, detach };
}

test('letters, spaces and punctuation are sent; Backspace too', () => {
  const s = setup();
  for (const k of ['a', 'Z', ' ', '.', ',', '?', '7', 'Backspace']) expect(s.press(k).defaultPrevented).toBe(true);
  expect(s.got).toEqual(['a', 'Z', ' ', '.', ',', '?', '7', 'Backspace']);
});

test('other named keys are ignored', () => {
  const s = setup();
  for (const k of ['Shift', 'Enter', 'Tab', 'ArrowLeft', 'CapsLock', 'Escape', 'F5', 'Delete']) expect(s.press(k).defaultPrevented).toBe(false);
  expect(s.got).toEqual([]);
});

test('auto-repeat letters are ignored but repeated Backspace is sent', () => {
  const s = setup();
  s.press('a'); s.press('a', { repeat: true }); s.press('a', { repeat: true });
  s.press('Backspace'); s.press('Backspace', { repeat: true }); s.press('Backspace', { repeat: true });
  expect(s.got).toEqual(['a', 'Backspace', 'Backspace', 'Backspace']);
});

test('IME composition and dead keys are ignored', () => {
  const s = setup();
  s.press('a', { isComposing: true });
  s.press('Dead');
  s.press('Process', { keyCode: 229 });
  s.press('e', { keyCode: 229 });
  expect(s.got).toEqual([]);
});

test('shortcuts with ctrl/meta/alt are left alone', () => {
  const s = setup();
  expect(s.press('c', { ctrlKey: true }).defaultPrevented).toBe(false);
  s.press('r', { metaKey: true });
  s.press('f', { altKey: true });
  s.press('Backspace', { ctrlKey: true });
  expect(s.got).toEqual([]);
});

test('AltGr characters (ctrl+alt on Windows) still count', () => {
  const s = setup();
  s.press('@', { ctrlKey: true, altKey: true });
  s.press('a', { getModifierState: (m) => m === 'AltGraph', altKey: true });
  expect(s.got).toEqual(['@', 'a']);
});

test("Space, ' and / are prevented from scrolling or opening quick find", () => {
  const s = setup();
  for (const k of [' ', "'", '/']) expect(s.press(k).defaultPrevented).toBe(true);
  // even an auto-repeat that is not sent still must not scroll the page
  expect(s.press(' ', { repeat: true }).defaultPrevented).toBe(true);
});

test('detach stops listening', () => {
  const s = setup();
  s.detach();
  s.press('a');
  expect(s.got).toEqual([]);
});

test('keys typed into a text box (the nickname box) are left to the box', () => {
  class FakeInput extends EventTarget { constructor() { super(); this.tagName = 'INPUT'; this.type = 'text'; } }
  const input = new FakeInput();
  const got = [];
  attachTypingKeys(input, (k) => got.push(k));
  for (const key of ['K', 'e', ' ', 'Backspace']) {
    const e = new Event('keydown', { cancelable: true });
    Object.assign(e, { key, repeat: false, ctrlKey: false, metaKey: false, altKey: false, isComposing: false, keyCode: 65 });
    input.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(false);
  }
  expect(got).toEqual([]);
});
