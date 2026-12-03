// Turns key presses into race commands. Uses event.code, so it is the key's
// position on the keyboard that counts, whatever the layout.
export const KEYMAP = {
  KeyQ: { horse: 0, leg: 'FL', action: 'lift' }, KeyW: { horse: 0, leg: 'FL', action: 'stomp' },
  KeyE: { horse: 0, leg: 'FR', action: 'lift' }, KeyR: { horse: 0, leg: 'FR', action: 'stomp' },
  KeyA: { horse: 0, leg: 'BL', action: 'lift' }, KeyS: { horse: 0, leg: 'BL', action: 'stomp' },
  KeyD: { horse: 0, leg: 'BR', action: 'lift' }, KeyF: { horse: 0, leg: 'BR', action: 'stomp' },
  KeyU: { horse: 1, leg: 'FL', action: 'lift' }, KeyI: { horse: 1, leg: 'FL', action: 'stomp' },
  KeyO: { horse: 1, leg: 'FR', action: 'lift' }, KeyP: { horse: 1, leg: 'FR', action: 'stomp' },
  KeyJ: { horse: 1, leg: 'BL', action: 'lift' }, KeyK: { horse: 1, leg: 'BL', action: 'stomp' },
  KeyL: { horse: 1, leg: 'BR', action: 'lift' }, Semicolon: { horse: 1, leg: 'BR', action: 'stomp' },
};
export const GETUP_KEYS = { Space: 0, Enter: 1 };
const GETUP_ALIASES = { ...GETUP_KEYS, NumpadEnter: 1 };
export const RESTART_KEY = 'Escape';
// Keys next to the game keys that Firefox uses to open Quick Find, which would steal focus from both players.
const SWALLOW = new Set(['Quote', 'Slash', 'Backquote']);

export function attachKeyboard(target, race, { onTap } = {}) {
  const onKey = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const leg = KEYMAP[e.code];
    if (SWALLOW.has(e.code)) { e.preventDefault(); return; }
    const getUp = GETUP_ALIASES[e.code];
    if (!leg && getUp === undefined && e.code !== RESTART_KEY) return;
    e.preventDefault();
    if (e.repeat) return; // holding a key is one tap
    if (leg) race.command(leg.horse, leg.leg, leg.action);
    else if (getUp !== undefined) race.getUpTap(getUp);
    else race.reset();
    onTap?.(e.code);
  };
  target.addEventListener('keydown', onKey);
  return () => target.removeEventListener('keydown', onKey);
}
