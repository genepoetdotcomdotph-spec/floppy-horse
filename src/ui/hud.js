import { KEYMAP, GETUP_KEYS } from '../input/keyboard.js';
import { LEGS, TRACK } from '../sim/config.js';
import { HORSE_COLORS } from '../render/scene.js';

const LEG_NAMES = { FL: 'Front L', FR: 'Front R', BL: 'Back L', BR: 'Back R' };
const KEY_LABEL = (code) => code === 'Semicolon' ? ';' : code.replace(/^Key/, '');
const GETUP_LABEL = { Space: 'SPACE', Enter: 'ENTER' };

export const fmtTime = (t) => {
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
};

export function createHud(root, race) {
  const players = race.horses.length;
  const keysFor = (i) => Object.entries(KEYMAP).filter(([, v]) => v.horse === i);
  const getUpKey = (i) => Object.keys(GETUP_KEYS).find(k => GETUP_KEYS[k] === i);

  const panels = [];
  let html = `
    <div class="top">
      <div class="title">Floppy Horse Race · 100 m</div>
      <div class="timer">0:00.0</div>
      <div class="bar">${Array.from({ length: 9 }, (_, i) => `<div class="tick" style="left:${(i + 1) * 10}%"></div>`).join('')}
        ${race.horses.map((_, i) => `<div class="pin" data-p="${i}" style="background:${HORSE_COLORS[i]};left:0%">${i + 1}</div>`).join('')}
      </div>
    </div>
    <div class="hint">Tap the <b>top key</b> to lift a leg, the <b>bottom key</b> to stomp it down. Don't lift too many at once!</div>
    <div class="center"><div class="count"></div><div class="winner"><h1></h1><div class="times"></div><div class="again">Press Esc to race again</div>
      <button class="again-btn" type="button">Race again</button></div></div>
    <div class="toast"></div>
    <div class="cover"><div><b>Click to play</b><span>The keyboard is yours once the page has focus</span></div></div>`;
  for (let i = 0; i < Math.min(players, 2); i++) {
    const keys = keysFor(i);
    html += `
    <div class="prompt p${i}">MASH ${GETUP_LABEL[getUpKey(i)]} TO GET UP!<div class="meter"><div></div></div></div>
    <div class="panel p${i}" style="--c:${HORSE_COLORS[i]}">
      <div class="head"><div class="swatch"></div><div class="name">PLAYER ${i + 1}</div><div class="dist">0.0<small> m</small></div></div>
      <div class="status">Get ready…</div>
      <div class="keys">${LEGS.map(leg => {
        const lift = keys.find(([, v]) => v.leg === leg && v.action === 'lift')[0];
        const stomp = keys.find(([, v]) => v.leg === leg && v.action === 'stomp')[0];
        return `<div class="leg" data-leg="${leg}"><div class="lbl">${LEG_NAMES[leg]}</div>
          <div class="pair"><div class="key lift" data-code="${lift}">${KEY_LABEL(lift)}</div><div class="key stomp" data-code="${stomp}">${KEY_LABEL(stomp)}</div></div>
          <div class="state">down</div></div>`;
      }).join('')}</div>
      <div class="getkey">Fell over? Mash <b>${GETUP_LABEL[getUpKey(i)]}</b> · Esc restarts</div>
    </div>`;
  }
  root.innerHTML = html;
  for (let i = 0; i < Math.min(players, 2); i++) {
    const panel = root.querySelector(`.panel.p${i}`);
    panels.push({
      dist: panel.querySelector('.dist'), status: panel.querySelector('.status'),
      legs: Object.fromEntries(LEGS.map(l => [l, panel.querySelector(`.leg[data-leg="${l}"]`)])),
      prompt: root.querySelector(`.prompt.p${i}`), meter: root.querySelector(`.prompt.p${i} .meter div`),
    });
  }
  const timer = root.querySelector('.timer');
  const pins = [...root.querySelectorAll('.pin')];
  const count = root.querySelector('.count');
  const winner = root.querySelector('.winner');
  const hint = root.querySelector('.hint');
  const toast = root.querySelector('.toast');
  const cover = root.querySelector('.cover');
  let lastCount = null, shownWinner = false, anyTap = false, toastFor = null;

  function confetti() {
    const colors = ['#ffd166', '#06d6a0', '#ef476f', '#118ab2', '#ffffff'];
    for (let i = 0; i < 120; i++) {
      const c = document.createElement('div');
      c.className = 'confetti';
      c.style.left = Math.random() * 100 + 'vw';
      c.style.background = colors[i % colors.length];
      c.style.animationDuration = 2 + Math.random() * 2.5 + 's';
      c.style.animationDelay = Math.random() * 0.8 + 's';
      root.appendChild(c);
      setTimeout(() => c.remove(), 5500);
    }
  }

  return {
    setRace(r) { race = r; },
    onRaceAgain(fn) { root.querySelector('.again-btn').addEventListener('click', fn); },
    setFocused(on) { cover.classList.toggle('show', !on); },
    flashKey(code) {
      const el = root.querySelector(`.key[data-code="${code}"]`);
      if (KEYMAP[code]) anyTap = true;
      if (!el) return;
      el.classList.add('flash');
      setTimeout(() => el.classList.remove('flash'), 110);
    },
    update() {
      timer.textContent = fmtTime(race.time);
      race.horses.forEach((h, i) => {
        const d = Math.max(0, Math.min(TRACK.length, h.distance));
        if (pins[i]) pins[i].style.left = `${d}%`;
        const p = panels[i]; if (!p) return;
        p.dist.innerHTML = `${d.toFixed(1)}<small> m</small>`;
        for (const l of LEGS) {
          const lifted = h.legState[l] === 'lifted';
          p.legs[l].classList.toggle('lifted', lifted);
          p.legs[l].querySelector('.state').textContent = lifted ? '▲ lifted' : 'down';
        }
        const showPrompt = h.fallen && !h.gettingUp && h.finishTime === null;
        p.prompt.classList.toggle('show', showPrompt);
        p.meter.style.width = `${Math.round(h.getUpMeter * 100)}%`;
        p.status.textContent = h.finishTime !== null ? `🏁 Finished in ${fmtTime(h.finishTime)}`
          : h.gettingUp ? '💪 Heaving back up…'
          : h.fallen ? '😵 Flat on the ground!'
          : race.phase === 'countdown' ? 'Get ready…'
          : h.upDot < 0.8 ? '😬 Wobbling!' : '🐴 Trotting along';
      });
      // countdown
      let c = null;
      if (race.phase === 'countdown') c = String(Math.ceil(race.countdownLeft));
      else if (race.time < 0.8 && race.phase === 'running') c = 'GO!';
      if (c !== lastCount) {
        lastCount = c;
        count.classList.remove('show', 'go');
        if (c) { void count.offsetWidth; count.textContent = c; count.classList.add('show'); count.classList.toggle('go', c === 'GO!'); }
      }
      hint.style.display = anyTap && race.time > 6 ? 'none' : '';
      // first past the post is announced straight away
      if (race.winner !== null && race.phase === 'running' && toastFor !== race.winner) {
        toastFor = race.winner;
        toast.textContent = `PLAYER ${race.winner + 1} WINS!`;
        toast.classList.remove('show'); void toast.offsetWidth; toast.classList.add('show');
        confetti();
      }
      if (race.winner === null || race.phase === 'finished') {
        if (race.winner === null) toastFor = null;
        toast.classList.remove('show'); toast.textContent = '';
      }
      // winner
      const done = race.phase === 'finished';
      if (done && !shownWinner) {
        shownWinner = true;
        winner.querySelector('h1').textContent = `PLAYER ${race.winner + 1} WINS!`;
        winner.querySelector('.times').innerHTML = race.horses
          .map((h, i) => ({ i, t: h.finishTime })).sort((a, b) => a.t - b.t)
          .map(({ i, t }, place) => `${['🥇', '🥈', '🥉'][place] ?? ''} Player ${i + 1}: <b>${fmtTime(t)}</b>`).join('<br>');
        winner.classList.add('show');
        confetti();
      } else if (!done && shownWinner) {
        shownWinner = false; winner.classList.remove('show'); anyTap = false;
      }
    },
  };
}
