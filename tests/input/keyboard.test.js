import { attachKeyboard, KEYMAP, GETUP_KEYS, RESTART_KEY } from '../../src/input/keyboard.js';

const TABLE = [
  ['KeyQ', 0, 'FL', 'lift'], ['KeyW', 0, 'FL', 'stomp'], ['KeyE', 0, 'FR', 'lift'], ['KeyR', 0, 'FR', 'stomp'],
  ['KeyA', 0, 'BL', 'lift'], ['KeyS', 0, 'BL', 'stomp'], ['KeyD', 0, 'BR', 'lift'], ['KeyF', 0, 'BR', 'stomp'],
  ['KeyU', 1, 'FL', 'lift'], ['KeyI', 1, 'FL', 'stomp'], ['KeyO', 1, 'FR', 'lift'], ['KeyP', 1, 'FR', 'stomp'],
  ['KeyJ', 1, 'BL', 'lift'], ['KeyK', 1, 'BL', 'stomp'], ['KeyL', 1, 'BR', 'lift'], ['Semicolon', 1, 'BR', 'stomp'],
];

function setup() {
  const target = new EventTarget();
  const race = { command: vi.fn(), getUpTap: vi.fn(), reset: vi.fn() };
  const onTap = vi.fn();
  const detach = attachKeyboard(target, race, { onTap });
  const press = (code, extra = {}) => {
    const e = new Event('keydown', { cancelable: true });
    Object.assign(e, { code, repeat: false, ctrlKey: false, metaKey: false, altKey: false, ...extra });
    e.preventDefault = vi.fn();
    target.dispatchEvent(e);
    return e;
  };
  return { race, onTap, detach, press };
}

test('the keymap has exactly the 16 leg keys', () => {
  expect(Object.keys(KEYMAP).sort()).toEqual(TABLE.map(r => r[0]).sort());
  expect(GETUP_KEYS).toEqual({ Space: 0, Enter: 1 });
  expect(RESTART_KEY).toBe('Escape');
});

test.each(TABLE)('%s sends horse %i %s %s', (code, horse, leg, action) => {
  const { race, onTap, press } = setup();
  press(code);
  expect(race.command).toHaveBeenCalledExactlyOnceWith(horse, leg, action);
  expect(onTap).toHaveBeenCalledWith(code);
});

test('Space and Enter send getUpTap(0) and getUpTap(1)', () => {
  const { race, press } = setup();
  press('Space'); press('Enter'); press('NumpadEnter');
  expect(race.getUpTap.mock.calls).toEqual([[0], [1], [1]]);
});

test('Escape calls reset once', () => {
  const { race, press } = setup();
  press('Escape');
  expect(race.reset).toHaveBeenCalledTimes(1);
});

test('auto-repeat keydowns are ignored', () => {
  const { race, press } = setup();
  press('KeyQ', { repeat: true }); press('Space', { repeat: true });
  expect(race.command).not.toHaveBeenCalled();
  expect(race.getUpTap).not.toHaveBeenCalled();
});

test('game keys call preventDefault, other keys do not', () => {
  const { press } = setup();
  for (const code of ['KeyQ', 'Space', 'Enter', 'Semicolon', 'Escape']) expect(press(code).preventDefault).toHaveBeenCalled();
  for (const code of ['KeyZ', 'F5', 'Tab']) expect(press(code).preventDefault).not.toHaveBeenCalled();
});

test("Firefox quick-find keys (' / `) are swallowed without sending anything", () => {
  const { race, press } = setup();
  for (const code of ['Quote', 'Slash', 'Backquote']) expect(press(code).preventDefault).toHaveBeenCalled();
  expect(race.command).not.toHaveBeenCalled();
  expect(race.getUpTap).not.toHaveBeenCalled();
  expect(race.reset).not.toHaveBeenCalled();
});

test('two different keys in the same tick both register', () => {
  const { race, press } = setup();
  press('KeyQ'); press('KeyU');
  expect(race.command.mock.calls).toEqual([[0, 'FL', 'lift'], [1, 'FL', 'lift']]);
});

test('keys with ctrl, meta or alt held are left alone', () => {
  const { race, press } = setup();
  for (const mod of ['ctrlKey', 'metaKey', 'altKey']) {
    const e = press('KeyR', { [mod]: true });
    expect(e.preventDefault).not.toHaveBeenCalled();
  }
  expect(race.command).not.toHaveBeenCalled();
});

test('detach stops further commands', () => {
  const { race, detach, press } = setup();
  detach();
  press('KeyQ');
  expect(race.command).not.toHaveBeenCalled();
});
