import { createRace } from './sim/race.js';
import { DT } from './sim/config.js';
import { attachKeyboard } from './input/keyboard.js';
import { createScene } from './render/scene.js';
import { createCamera } from './render/camera.js';
import { createHud } from './ui/hud.js';

const MAX_STEPS_PER_FRAME = 5;

async function boot() {
  const race = await createRace({ horseCount: 2 });
  const canvas = document.getElementById('game');
  const scene = createScene(canvas, race);
  const cam = createCamera();
  const hud = createHud(document.getElementById('hud'), race);

  // Wrap reset so the picture and camera start fresh too.
  const reset = race.reset;
  race.reset = () => { reset(); scene.rebuild(race); cam.snap(); };
  attachKeyboard(window, race, { onTap: hud.flashKey });

  const resize = () => {
    const w = window.innerWidth, h = window.innerHeight;
    scene.resize(w, h); cam.resize(w, h);
  };
  window.addEventListener('resize', resize);
  resize();

  let acc = 0;
  // How many physics steps a frame of this length runs. Extra time is dropped,
  // so a hidden tab or a long hiccup never fast-forwards the race.
  const plan = (seconds) => {
    acc += Math.max(0, seconds);
    const n = Math.min(MAX_STEPS_PER_FRAME, Math.floor(acc / DT + 1e-6));
    acc = n === MAX_STEPS_PER_FRAME ? 0 : acc - n * DT;
    return n;
  };
  window.__race = race;
  window.__advance = (seconds) => { const saved = acc; acc = 0; const n = plan(seconds); acc = saved; return n; };

  let last = performance.now();
  const frame = (now) => {
    const dt = (now - last) / 1000; last = now;
    const n = plan(dt);
    for (let i = 0; i < n; i++) race.step();
    for (const e of race.drainEvents()) {
      if (e.type === 'stomp' || e.type === 'fall') scene.puff(e.horse);
      onEvent?.(e);
    }
    const visDt = Math.min(dt, 0.1);
    scene.sync(visDt);
    cam.update(race.horses, visDt);
    hud.update();
    scene.render(cam.camera);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  document.getElementById('loading').classList.add('gone');
}

let onEvent = null;
export function setEventHandler(fn) { onEvent = fn; }

boot().catch((err) => {
  const el = document.getElementById('loading');
  el.textContent = 'Oops, the horses escaped: ' + err.message;
  console.error(err);
});
