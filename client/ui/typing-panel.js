// The big typing strip along the bottom of the race screen.
import { wpm } from '../../shared/stats.js';
import { GETUP_MS } from '../../shared/protocol.js';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const shown = (c) => (c === ' ' ? ' ' : c);

export function createTypingPanel(root) {
  const box = el('div', 'typing');
  const top = el('div', 'typing-top');
  const speed = el('div', 'typing-wpm', '0');
  speed.append(el('small', null, ' WPM'));
  const speedNum = speed.firstChild;
  const banner = el('div', 'typing-banner');
  const bannerText = el('span');
  const bar = el('div', 'typing-rise'); const barFill = el('div'); bar.append(barFill);
  banner.append(bannerText, bar);
  top.append(speed, banner);
  const view = el('div', 'typing-view');
  const line = el('div', 'typing-text');
  view.append(line);
  box.append(top, view);
  root.append(box);
  box.hidden = true;

  let chars = [], red = el('span', 'typing-wrong'), last = { correct: -1, wrong: null, phase: null };

  function keepInView(node) {
    if (!node) return;
    const lineH = parseFloat(getComputedStyle(line).lineHeight) || 40;
    const want = Math.max(0, node.offsetTop - lineH * 0.15 - (node.offsetTop > lineH ? lineH : 0));
    if (Math.abs(view.scrollTop - want) > 2) view.scrollTo({ top: want, behavior: 'smooth' });
  }

  return {
    show(text) {
      line.replaceChildren();
      // letters are grouped into words so a line only ever breaks between words
      chars = [];
      let word = null;
      for (const c of text) {
        // a space stays a real space, so the line can wrap there
        const s = el('span', c === ' ' ? 'ch sp' : 'ch', c);
        chars.push(s);
        if (c === ' ') { word = null; line.append(s); continue; }
        if (!word) { word = el('span', 'word'); line.append(word); }
        word.append(s);
      }
      chars[0]?.classList.add('next');
      last = { correct: 0, wrong: '', phase: 'ok' };
      speedNum.textContent = '0';
      box.className = 'typing';
      box.hidden = false;
      view.scrollTop = 0;
    },
    // typing: the local typing state; t: ms since GO
    update(ty, t) {
      if (!chars.length) return;
      if (ty.correct !== last.correct) {
        const from = Math.max(0, Math.min(last.correct, ty.correct)), to = Math.max(last.correct, ty.correct);
        for (let i = from; i < to && i < chars.length; i++) chars[i].classList.toggle('done', i < ty.correct);
        chars[last.correct]?.classList.remove('next');
        chars[ty.correct]?.classList.add('next');
      }
      if (ty.wrong !== last.wrong || ty.correct !== last.correct) {
        if (ty.wrong) {
          red.textContent = [...ty.wrong].map(shown).join('');
          const at = chars[ty.correct];
          if (at) at.parentNode.insertBefore(red, at); else line.append(red);
        } else red.remove();
        keepInView(ty.wrong ? red : chars[ty.correct]);
      }
      if (ty.phase !== last.phase) {
        box.classList.toggle('flopped', ty.phase === 'flopped');
        box.classList.toggle('rising', ty.phase === 'rising');
        box.classList.toggle('done', ty.phase === 'done');
        bannerText.textContent = ty.phase === 'flopped' ? 'Oops! Backspace to get up!'
          : ty.phase === 'rising' ? 'Getting up…' : ty.phase === 'done' ? 'Finished!' : '';
      }
      if (ty.phase === 'rising') {
        const k = Math.max(0, Math.min(1, (t - (ty.riseUntil - GETUP_MS)) / GETUP_MS));
        barFill.style.width = `${(k * 100).toFixed(1)}%`;
      }
      if (ty.phase !== 'done') speedNum.textContent = String(Math.round(wpm(ty.correct, t)));
      last = { correct: ty.correct, wrong: ty.wrong, phase: ty.phase };
    },
    hide() { box.hidden = true; },
  };
}
