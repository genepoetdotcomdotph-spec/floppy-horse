// Tiny DOM helper. Text always goes in as text, never as HTML.
export function h(tag, attrs = {}, ...kids) {
  const [name, ...classes] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (classes.length) el.className = classes.join(' ');
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'class') el.className += ' ' + v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) {
    if (kid === null || kid === undefined || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}
export const DIFF_LABEL = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
export const DIFF_HINT = { easy: 'Short simple words', medium: 'Silly sentences', hard: 'Tricky spellings & numbers' };
export const pct = (a) => `${Math.round(a * 100)}%`;
export const placeText = (n) => n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`;
export const medal = (n) => ['🥇', '🥈', '🥉'][n - 1] ?? '';

// personal best, kept in this browser
export function getBest(difficulty) {
  try { return JSON.parse(localStorage.getItem(`fhr.pb.${difficulty}`)) ?? null; } catch { return null; }
}
export function saveBest(difficulty, wpm, accuracy) {
  const old = getBest(difficulty);
  if (old && old.wpm >= wpm) return { best: old, isNew: false };
  const best = { wpm, accuracy, at: Date.now() };
  try { localStorage.setItem(`fhr.pb.${difficulty}`, JSON.stringify(best)); } catch { /* private mode */ }
  return { best, isNew: true, old };
}
export const getNick = () => { try { return localStorage.getItem('fhr.nick') ?? ''; } catch { return ''; } };
export const setNick = (n) => { try { localStorage.setItem('fhr.nick', n); } catch { /* fine */ } };
