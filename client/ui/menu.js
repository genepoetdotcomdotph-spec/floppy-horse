import { GAS } from '../platform.js';
// Home page, nickname box, practice setup, join-by-link and message screens.
import { h, DIFF_LABEL, DIFF_HINT, getBest, getNick, setNick } from './dom.js';
import { checkNickname } from '../../shared/names.js';
import { DIFFICULTIES } from '../../shared/protocol.js';

function nickBox(onChange) {
  const input = h('input.nick', { type: 'text', maxlength: 16, placeholder: 'Your nickname', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Nickname', value: getNick() });
  const note = h('div.nick-note');
  const check = () => {
    const r = checkNickname(input.value);
    note.textContent = input.value.trim() === '' ? 'Pick a nickname for the race' : r.ok ? '' : r.reason;
    input.classList.toggle('bad', !r.ok && input.value.trim() !== '');
    onChange?.(r);
    return r;
  };
  input.addEventListener('input', check);
  return { el: h('div.nick-wrap', {}, h('label.nick-label', {}, '🏇 Nickname'), input, note), check, input };
}

export function menuScreen({ online = true, friends = online, onQuick, onFriends, onPractice, onBoard, onStable }) {
  const nick = nickBox();
  const need = (fn) => () => { const r = nick.check(); if (!r.ok) { nick.input.focus(); nick.input.classList.add('shake'); setTimeout(() => nick.input.classList.remove('shake'), 400); return; } fn(r.name); };
  const bests = DIFFICULTIES.map(d => getBest(d)).filter(Boolean);
  return h('div.screen.menu', {},
    h('div.card.menu-card', {},
      h('div.logo', {}, h('span.logo-horse', {}, '🐴'), h('h1', {}, 'Floppy Horse', h('br'), 'Typing Race')),
      h('p.tag', {}, 'Type to gallop. Typo? Your horse flops. ', h('b', {}, 'Backspace'), ' gets it back up!'),
      nick.el,
      h('div.big-buttons', {},
        online ? h('button.btn.btn-quick', { type: 'button', onclick: need(onQuick) }, h('span.ic', {}, '⚡'), h('span', {}, 'Quick race', h('small', {}, 'Race strangers now'))) : null,
        friends ? h('button.btn.btn-friends', { type: 'button', onclick: need(onFriends) }, h('span.ic', {}, '🔗'), h('span', {}, 'Race with friends', h('small', {}, 'Get a link to share'))) : null,
        h('button.btn.btn-practice', { type: 'button', onclick: () => onPractice(nick.check().ok ? nick.check().name : 'You') }, h('span.ic', {}, '🎯'), h('span', {}, 'Practice', h('small', {}, 'Just you & computer horses'))),
        h('button.btn.btn-board', { type: 'button', onclick: onBoard }, h('span.ic', {}, '🏆'), h('span', {}, 'Leaderboard', h('small', {}, 'Fastest typists today'))),
        onStable ? h('button.btn.btn-stable', { type: 'button', onclick: () => { if (nick.check().ok) setNick(nick.check().name); onStable(); } }, h('span.ic', {}, '🦄'), h('span', {}, 'The Stable', h('small', {}, 'Pegasus, unicorn, hats & more'))) : null,
      ),
      bests.length ? h('div.pb-strip', {}, 'Your bests: ', ...DIFFICULTIES.filter(d => getBest(d)).map(d => h('span.pb-chip', {}, `${DIFF_LABEL[d]} ${Math.round(getBest(d).wpm)} WPM`))) : null,
    ));
}

export function difficultyPicker(selected, onPick) {
  const wrap = h('div.diff-pick', { role: 'radiogroup', 'aria-label': 'Difficulty' });
  const draw = (cur) => {
    wrap.replaceChildren(...DIFFICULTIES.map(d => h(`button.diff.diff-${d}${d === cur ? '.on' : ''}`, {
      type: 'button', role: 'radio', 'aria-checked': d === cur ? 'true' : 'false',
      onclick: () => { draw(d); onPick(d); },
    }, h('b', {}, DIFF_LABEL[d]), h('small', {}, DIFF_HINT[d]))));
  };
  draw(selected);
  return wrap;
}

export function friendsScreen({ onCreate, onBack }) {
  let diff = 'medium';
  return h('div.screen', {}, h('div.card', {},
    h('h2', {}, '🔗 Race with friends'),
    h('p.sub', {}, 'Pick how hard the text is. You get a link to send to up to 5 friends.'),
    difficultyPicker(diff, (d) => { diff = d; }),
    h('div.row', {},
      h('button.btn.btn-ghost', { type: 'button', onclick: onBack }, '← Back'),
      h('button.btn.btn-go', { type: 'button', onclick: () => onCreate(diff) }, 'Create race'))));
}

export function practiceScreen({ name, onGo, onBack }) {
  let diff = 'medium', bots = 3;
  const count = h('b.bot-count', {}, String(bots));
  const horses = h('div.bot-row', {});
  const drawHorses = () => horses.replaceChildren(...Array.from({ length: bots }, () => h('span', {}, '🐴')));
  drawHorses();
  const step = (d) => () => { bots = Math.max(0, Math.min(5, bots + d)); count.textContent = String(bots); drawHorses(); };
  const best = h('div.pb-line');
  const showBest = () => { const b = getBest(diff); best.textContent = b ? `Your best on ${DIFF_LABEL[diff]}: ${Math.round(b.wpm)} WPM` : 'No personal best yet on this one'; };
  showBest();
  return h('div.screen', {}, h('div.card', {},
    h('h2', {}, '🎯 Practice'),
    h('p.sub', {}, GAS ? 'Type a nickname on the menu and your finished races go on the leaderboard.' : 'Just for fun — practice never counts on the leaderboard.'),
    difficultyPicker(diff, (d) => { diff = d; showBest(); }),
    h('div.bots', {}, h('span', {}, 'Computer horses'),
      h('button.step', { type: 'button', 'aria-label': 'Fewer computer horses', onclick: step(-1) }, '−'), count,
      h('button.step', { type: 'button', 'aria-label': 'More computer horses', onclick: step(1) }, '+'), horses),
    best,
    h('div.row', {},
      h('button.btn.btn-ghost', { type: 'button', onclick: onBack }, '← Menu'),
      h('button.btn.btn-go', { type: 'button', onclick: () => onGo({ difficulty: diff, bots, name }) }, 'Start practice'))));
}

export function joinScreen({ code, onJoin, onBack }) {
  const nick = nickBox();
  const go = () => { const r = nick.check(); if (r.ok) onJoin(r.name); else nick.input.focus(); };
  nick.input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  return h('div.screen', {}, h('div.card', {},
    h('h2', {}, "🏇 You're invited to a race!"),
    h('p.sub', {}, 'Race code ', h('b.code', {}, code)),
    nick.el,
    h('div.row', {},
      h('button.btn.btn-ghost', { type: 'button', onclick: onBack }, '← Menu'),
      h('button.btn.btn-go', { type: 'button', onclick: go }, 'Join race'))));
}

export function messageScreen({ title, text, emoji = '🐴', buttons }) {
  return h('div.screen', {}, h('div.card.msg-card', {},
    h('div.msg-emoji', {}, emoji),
    h('h2.msg-title', {}, title),
    text ? h('p.sub', {}, text) : null,
    h('div.row', {}, ...buttons.map(b => h(`button.btn${b.primary ? '.btn-go' : '.btn-ghost'}`, { type: 'button', onclick: b.onClick }, b.label)))));
}
