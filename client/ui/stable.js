// The Stable: pick what your horse is (horse, pegasus, unicorn, alicorn), its colours and accessories.
// Changes show at once on the horse behind the card (onChange), and Save keeps them on this device.
import { h } from './dom.js';
import { KINDS, COATS, MANES, SADDLES, HATS, EXTRAS, KIND_LABEL, KIND_EMOJI, HAT_LABEL, EXTRA_LABEL, checkStyle } from '../../shared/style.js';

const STYLE_KEY = 'fhr.style';
export const getStyle = () => { try { return checkStyle(JSON.parse(localStorage.getItem(STYLE_KEY) || 'null')); } catch { return checkStyle(null); } };
export const setStyle = (s) => { try { localStorage.setItem(STYLE_KEY, JSON.stringify(checkStyle(s))); } catch { /* fine */ } };

export function stableScreen({ style: initial, onChange, onBack, onSave }) {
  let style = checkStyle(initial);
  const set = (patch) => { style = checkStyle({ ...style, ...patch }); draw(); onChange(style); };

  const kindRow = h('div.kind-row', { role: 'radiogroup', 'aria-label': 'Kind of horse' });
  const coatRow = h('div.swatches', { role: 'radiogroup', 'aria-label': 'Coat colour' });
  const maneRow = h('div.swatches', { role: 'radiogroup', 'aria-label': 'Mane and tail' });
  const saddleRow = h('div.swatches', { role: 'radiogroup', 'aria-label': 'Saddle colour' });
  const hatRow = h('div.chip-row', { role: 'radiogroup', 'aria-label': 'Hat' });
  const extraRow = h('div.chip-row', { role: 'radiogroup', 'aria-label': 'Accessory' });

  const swatch = (value, cur, pick, label) => h(`button.swatch${value === cur ? '.on' : ''}${value === null ? '.lane' : ''}${value === 'rainbow' ? '.rainbow' : ''}`, {
    type: 'button', role: 'radio', 'aria-checked': value === cur ? 'true' : 'false', title: label,
    style: value && value !== 'rainbow' ? { background: value } : undefined, onclick: () => pick(value),
  }, value === null ? h('span', {}, 'Lane') : null);
  const chip = (value, cur, pick, label) => h(`button.chip${value === cur ? '.on' : ''}`, { type: 'button', role: 'radio', 'aria-checked': value === cur ? 'true' : 'false', onclick: () => pick(value) }, label);

  function draw() {
    kindRow.replaceChildren(...KINDS.map(k => h(`button.kind.kind-${k}${k === style.kind ? '.on' : ''}`, { type: 'button', role: 'radio', 'aria-checked': k === style.kind ? 'true' : 'false', onclick: () => set({ kind: k }) },
      h('span.ic', {}, KIND_EMOJI[k]), h('span', {}, KIND_LABEL[k]))));
    coatRow.replaceChildren(swatch(null, style.coat, (v) => set({ coat: v }), 'Lane colour'), ...COATS.map(c => swatch(c, style.coat, (v) => set({ coat: v }), c)));
    maneRow.replaceChildren(...MANES.map(c => swatch(c, style.mane, (v) => set({ mane: v }), c === 'rainbow' ? 'Rainbow' : c)));
    saddleRow.replaceChildren(swatch(null, style.saddle, (v) => set({ saddle: v }), 'Lane colour'), ...SADDLES.map(c => swatch(c, style.saddle, (v) => set({ saddle: v }), c)));
    hatRow.replaceChildren(...HATS.map(v => chip(v, style.hat, (x) => set({ hat: x }), HAT_LABEL[v])));
    extraRow.replaceChildren(...EXTRAS.map(v => chip(v, style.extra, (x) => set({ extra: x }), EXTRA_LABEL[v])));
  }
  draw();

  const group = (label, row) => h('div.stable-group', {}, h('div.stable-label', {}, label), row);
  return h('div.screen.stable-screen', {},
    h('div.card.stable-card', {},
      h('h2', {}, '🏠 The Stable'),
      h('p.sub', {}, 'Dress up your horse. Your friends see it in the race, and it is remembered on this device.'),
      group('Kind', kindRow),
      group('Coat', coatRow),
      group('Mane & tail', maneRow),
      group('Saddle', saddleRow),
      group('Hat', hatRow),
      group('Accessory', extraRow),
      h('div.row.between', {},
        h('button.btn.btn-back', { type: 'button', onclick: onBack }, '← Menu'),
        h('div.row', {},
          h('button.btn', { type: 'button', onclick: () => set(randomStyle()) }, '🎲 Surprise me'),
          h('button.btn.btn-go.btn-save', { type: 'button', onclick: () => onSave(style) }, 'Save'),
        ),
      ),
    ));
}

export function randomStyle(rnd = Math.random) {
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  return checkStyle({ kind: pick(KINDS), coat: pick(COATS), mane: pick(MANES), saddle: pick(SADDLES), hat: pick(HATS), extra: pick(EXTRAS) });
}
