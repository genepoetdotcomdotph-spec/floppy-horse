// Turns keyboard presses into typed characters for the race.
const ALWAYS_BLOCK = new Set([' ', "'", '/']);   // page scroll, Firefox quick find

export function attachTypingKeys(target, onKey) {
  function down(e) {
    const altGr = e.getModifierState?.('AltGraph') || (e.ctrlKey && e.altKey);
    if (!altGr && (e.ctrlKey || e.metaKey || e.altKey)) return;   // browser shortcuts stay theirs
    if (e.isComposing || e.keyCode === 229) return;                // IME and dead keys
    const k = e.key;
    const typed = k === 'Backspace' || (typeof k === 'string' && k.length === 1);
    if (typed || ALWAYS_BLOCK.has(k)) e.preventDefault();
    if (!typed) return;
    if (e.repeat && k !== 'Backspace') return;                     // holding a letter does not type it again
    onKey(k);
  }
  target.addEventListener('keydown', down);
  return () => target.removeEventListener('keydown', down);
}
