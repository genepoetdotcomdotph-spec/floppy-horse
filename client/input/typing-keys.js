// Turns keyboard presses into typed characters for the race.
const ALWAYS_BLOCK = new Set([' ', "'", '/']);   // page scroll, Firefox quick find

// Keys typed into a text box (the nickname box) belong to that box, not to the race.
function inTextBox(e) {
  const el = e.target;
  return !!el && (el.isContentEditable || (el.tagName === 'INPUT' && !['button', 'checkbox', 'radio', 'submit', 'range'].includes(el.type)) || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT');
}

export function attachTypingKeys(target, onKey) {
  function down(e) {
    if (inTextBox(e)) return;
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
