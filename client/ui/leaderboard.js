// The public Top 20.
import { h, pct, medal, DIFF_LABEL } from './dom.js';
import { DIFFICULTIES } from '../../shared/protocol.js';

export function leaderboardScreen({ onBack, fetchBoard, note }) {
  let diff = 'medium', period = 'today';
  const body = h('div.board-body', {}, 'Loading…');
  const diffTabs = h('div.tabs', { role: 'tablist' });
  const periodTabs = h('div.tabs.small-tabs', { role: 'tablist' });
  const tabs = () => {
    diffTabs.replaceChildren(...DIFFICULTIES.map(d => h(`button.tab${d === diff ? '.on' : ''}`, { type: 'button', role: 'tab', 'aria-selected': String(d === diff), onclick: () => { diff = d; load(); } }, DIFF_LABEL[d])));
    periodTabs.replaceChildren(...[['today', 'Today'], ['all', 'All time']].map(([p, l]) => h(`button.tab${p === period ? '.on' : ''}`, { type: 'button', role: 'tab', 'aria-selected': String(p === period), onclick: () => { period = p; load(); } }, l)));
  };
  let seq = 0;
  async function load() {
    tabs();
    const mine = ++seq;
    body.replaceChildren(h('div.board-empty', {}, 'Loading…'));
    let rows;
    try { rows = await fetchBoard(diff, period); } catch {
      if (mine === seq) body.replaceChildren(h('div.board-empty', {}, "Can't reach the game server — try Practice"));
      return;
    }
    if (mine !== seq) return;
    if (!rows.length) { body.replaceChildren(h('div.board-empty', {}, period === 'today' ? 'Nobody has raced yet today. Be the first!' : 'No results yet. Be the first!')); return; }
    body.replaceChildren(h('table.board-table', {},
      h('thead', {}, h('tr', {}, h('th', {}, '#'), h('th', {}, 'Nickname'), h('th', {}, 'WPM'), h('th', {}, 'Accuracy'), h('th', {}, 'Date'))),
      h('tbody', {}, ...rows.map((r, i) => h('tr', {},
        h('td.place', {}, medal(i + 1) || String(i + 1)), h('td.pname', {}, r.name), h('td.wpm', {}, String(Math.round(r.wpm))),
        h('td', {}, pct(r.accuracy)), h('td.date', {}, new Date(r.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })))))));
  }
  load();
  return h('div.screen', {}, h('div.card.board', {},
    h('h2', {}, '🏆 Leaderboard'), diffTabs, periodTabs, body,
    h('p.small', {}, note ?? 'Top 20 from online races. "Today" is by UTC time.'),
    h('div.row', {}, h('button.btn.btn-ghost', { type: 'button', onclick: onBack }, '← Menu'))));
}
