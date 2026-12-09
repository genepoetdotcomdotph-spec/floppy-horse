// On-screen display during a race: progress bar with everyone's pins and the big countdown.
import { h } from './dom.js';
import { HORSE_COLORS } from '../render/scene.js';

export function createRaceHud(root) {
  const pins = h('div.pins');
  const bar = h('div.bar', {}, ...Array.from({ length: 9 }, (_, i) => h('div.tick', { style: { left: `${(i + 1) * 10}%` } })), pins);
  const count = h('div.count');
  const status = h('div.race-status');
  const top = h('div.top', {}, h('div.title', {}, 'Floppy Horse Race · 100 m'), bar);
  const el = h('div.race-hud', {}, top, h('div.center', {}, count), status);
  root.append(el);
  let pinEls = new Map(), lastCount = null;
  return {
    setRacers(racers) {
      pinEls = new Map(racers.map(r => [r.id, h(`div.pin${r.me ? '.me' : ''}`, { title: r.name, style: { background: HORSE_COLORS[r.lane % HORSE_COLORS.length], left: '0%' } }, r.me ? '★' : String(r.lane + 1))]));
      pins.replaceChildren(...pinEls.values());
    },
    update(standings) {
      for (const s of standings) { const p = pinEls.get(s.id); if (p) p.style.left = `${Math.min(100, s.distance).toFixed(1)}%`; }
    },
    countdown(n) {
      if (n === lastCount) return;
      lastCount = n;
      count.className = 'count';
      if (n === null) return;
      count.textContent = n > 0 ? String(n) : 'GO!';
      void count.offsetWidth;
      count.className = `count show${n > 0 ? '' : ' go'}`;
      if (n <= 0) setTimeout(() => { if (lastCount === 0) count.className = 'count'; }, 700);
    },
    status(text) { status.textContent = text ?? ''; status.classList.toggle('show', !!text); },
    show(on) { el.hidden = !on; },
  };
}
