import { GAS } from '../platform.js';
// After the race.
import { h, pct, placeText, medal, DIFF_LABEL } from './dom.js';
import { HORSE_COLORS } from '../render/scene.js';

export function resultsScreen({ rows, meId, difficulty, pb, online, note, againLabel = 'Race again', canAgain = true, onAgain, onMenu }) {
  const mine = rows.find(r => r.id === meId);
  const head = mine ? (mine.dnf ? 'Did not finish' : `${medal(mine.place)} ${placeText(mine.place)} place!`) : 'Results';
  const table = h('table.results-table', {},
    h('thead', {}, h('tr', {}, h('th', {}, '#'), h('th', {}, 'Horse'), h('th', {}, 'WPM'), h('th', {}, 'Accuracy'), h('th', {}, 'Flops'))),
    h('tbody', {}, ...rows.map(r => h(`tr${r.id === meId ? '.me' : ''}`, { 'data-id': r.id },
      h('td.place', {}, r.dnf ? 'DNF' : `${medal(r.place)} ${r.place}`),
      h('td.who', {}, h('span.swatch', { style: { background: HORSE_COLORS[r.lane % HORSE_COLORS.length] } }), h('span.pname', {}, r.name),
        r.bot ? h('span.badge', {}, '🤖') : null, r.left ? h('span.badge', {}, 'left') : null,
        r.dnf ? h('span.badge', {}, `${Math.round(r.distance)} m`) : null),
      h('td.wpm', {}, String(Math.round(r.wpm))),
      h('td', {}, pct(r.accuracy)),
      h('td', {}, String(r.flops))))));
  return h('div.screen', {}, h('div.card.results', {},
    h('h2.results-head', {}, head),
    mine && !mine.dnf ? h('div.stats', {},
      h('div.stat', {}, h('b', {}, String(Math.round(mine.wpm))), h('span', {}, 'words / min')),
      h('div.stat', {}, h('b', {}, pct(mine.accuracy)), h('span', {}, 'accuracy')),
      h('div.stat', {}, h('b', {}, String(mine.flops)), h('span', {}, mine.flops === 1 ? 'flop' : 'flops'))) : null,
    pb?.isNew ? h('div.new-pb', {}, '🎉 New personal best!') : pb?.best ? h('div.pb-line', {}, `Your best on ${DIFF_LABEL[difficulty]}: ${Math.round(pb.best.wpm)} WPM`) : null,
    table,
    h('p.small', {}, note ?? (online ? 'Online races count on the leaderboard.' : (GAS ? 'Type a nickname on the menu to get on the leaderboard.' : 'Practice never counts on the leaderboard.'))),
    h('div.row', {},
      h('button.btn.btn-ghost', { type: 'button', onclick: onMenu }, 'Back to menu'),
      canAgain ? h('button.btn.btn-go', { type: 'button', onclick: onAgain }, againLabel) : h('div.wait', {}, againLabel))));
}
