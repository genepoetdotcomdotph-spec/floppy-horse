// The waiting room before a race.
import { h, DIFF_LABEL } from './dom.js';
import { HORSE_COLORS } from '../render/scene.js';
import { MAX_PLAYERS } from '../../shared/protocol.js';

export function lobbyScreen({ room, link, onStart, onLeave, quickSince }) {
  const me = room.you, host = room.hostId === me;
  const people = room.players.filter(p => !p.left);
  const list = h('ul.players', {}, ...people.map(p => h(`li${p.id === me ? '.me' : ''}`, {},
    h('span.swatch', { style: { background: HORSE_COLORS[p.lane % HORSE_COLORS.length] } }, String(p.lane + 1)),
    h('span.pname', {}, p.name), p.bot ? h('span.badge', {}, '🤖 computer') : null,
    p.id === room.hostId ? h('span.badge.host', {}, '👑 host') : null, p.id === me ? h('span.badge.you', {}, 'you') : null)),
    ...Array.from({ length: Math.max(0, MAX_PLAYERS - people.length) }, () => h('li.empty', {}, h('span.swatch'), h('span.pname', {}, 'empty lane'))));

  if (room.kind === 'quick') {
    const left = h('b.quick-left');
    const tick = () => { const s = Math.max(0, Math.ceil(15 - (performance.now() - quickSince) / 1000)); left.textContent = `${s}s`; };
    tick();
    const timer = setInterval(() => { if (!left.isConnected) clearInterval(timer); else tick(); }, 250);
    return h('div.screen', {}, h('div.card.lobby', {},
      h('h2', {}, '⚡ Quick race'), h('p.sub', {}, 'Finding horses to race… empty lanes get computer horses.'),
      h('div.quick-timer', {}, 'Starting in ', left),
      h('div.lobby-meta', {}, h('span.pill', {}, DIFF_LABEL[room.difficulty])),
      list,
      h('div.row', {}, h('button.btn.btn-ghost', { type: 'button', onclick: onLeave }, '← Leave'))));
  }

  const copyBtn = h('button.btn.btn-copy', { type: 'button' }, '📋 Copy link');
  copyBtn.addEventListener('click', async () => {
    let ok = false;
    try { await navigator.clipboard.writeText(link); ok = true; } catch {
      const sel = window.getSelection(); const r = document.createRange(); r.selectNodeContents(linkBox); sel.removeAllRanges(); sel.addRange(r);
      try { ok = document.execCommand('copy'); } catch { ok = false; }
    }
    copyBtn.textContent = ok ? '✅ Copied!' : 'Select & copy the link';
    setTimeout(() => { copyBtn.textContent = '📋 Copy link'; }, 1800);
  });
  const linkBox = h('code.share-link', {}, link);
  const waiting = room.waiting || (room.phase !== 'lobby' && room.phase !== 'finished');
  return h('div.screen', {}, h('div.card.lobby', {},
    h('h2', {}, '🔗 Race with friends'),
    waiting ? h('div.notice', {}, "Race in progress — you'll join the next round") : null,
    h('p.sub', {}, 'Send this link to your friends (up to 6 horses):'),
    h('div.share', {}, linkBox, copyBtn),
    h('div.lobby-meta', {}, h('span.pill', {}, DIFF_LABEL[room.difficulty]), h('span.pill', {}, `Code ${room.code}`), h('span.pill', {}, `${people.length}/${MAX_PLAYERS} horses`)),
    list,
    h('div.row', {},
      h('button.btn.btn-ghost', { type: 'button', onclick: onLeave }, '← Leave'),
      host && room.phase === 'lobby' ? h('button.btn.btn-go.btn-start', { type: 'button', onclick: onStart }, 'Start race!')
        : h('div.wait', {}, waiting ? 'Watch this space…' : 'Waiting for the host…'))));
}
