// Game sound: small generated effects, a horse neigh and a cheering crowd (short recordings built into
// the page), and an upbeat background tune (client/music.js). Starts on the first key press or click,
// because browsers only allow sound after the player has done something.
import { scheduleBar, makeNoise, BAR } from './music.js';
import neighUrl from './assets/neigh.mp3';
import cheerUrl from './assets/cheer.mp3';

const MUSIC_KEY = 'fh.music';
const MUSIC_MENU = 0.32, MUSIC_RACE = 0.14;   // quieter while racing so the typing clicks stay clear

function loadPref() { try { return localStorage.getItem(MUSIC_KEY) !== 'off'; } catch { return true; } }
function savePref(on) { try { localStorage.setItem(MUSIC_KEY, on ? 'on' : 'off'); } catch { /* private mode */ } }

// a data: URL (from the build) to bytes, without fetch (works inside Google's Apps Script frame too)
function bytesOf(dataUrl) {
  const bin = atob(dataUrl.slice(dataUrl.indexOf(',') + 1));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

export function createAudio() {
  let ctx = null, master = null, sfx = null, musicBus = null, noise = null;
  let musicOn = loadPref(), racing = false, nextBarAt = 0, bar = 0, pump = null;
  const samples = {};   // name -> AudioBuffer once decoded
  const listeners = new Set();

  function musicLevel() { return musicOn ? (racing ? MUSIC_RACE : MUSIC_MENU) : 0; }
  function fadeMusic(sec = 0.6) {
    if (!ctx) return;
    const t = ctx.currentTime;
    musicBus.gain.cancelScheduledValues(t);
    musicBus.gain.setValueAtTime(musicBus.gain.value, t);
    musicBus.gain.linearRampToValueAtTime(musicLevel(), t + sec);
  }
  function startMusic() {
    if (!ctx || pump) return;
    nextBarAt = ctx.currentTime + 0.1;
    const fill = () => {
      // keep about half a second of music queued ahead
      while (nextBarAt < ctx.currentTime + 0.6) {
        if (nextBarAt < ctx.currentTime) nextBarAt = ctx.currentTime + 0.05;   // after a hidden tab: pick up again
        scheduleBar(ctx, musicBus, bar++, nextBarAt, noise);
        nextBarAt += BAR;
      }
    };
    fill();
    pump = setInterval(fill, 150);
  }
  function stopMusicSoon() {
    // let the fade finish, then stop queuing notes
    setTimeout(() => { if (!musicOn && pump) { clearInterval(pump); pump = null; } }, 800);
  }

  const api = {
    ready: false,
    get music() { return musicOn; },
    get debug() { return { state: ctx?.state, samples: Object.keys(samples), musicLevel: musicBus ? +musicBus.gain.value.toFixed(3) : null, bars: bar }; },
    start() {
      if (ctx) { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return; }
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        ctx = new AC();
        master = ctx.createGain(); master.gain.value = 0.6; master.connect(ctx.destination);
        sfx = ctx.createGain(); sfx.gain.value = 0.85; sfx.connect(master);
        musicBus = ctx.createGain(); musicBus.gain.value = 0; musicBus.connect(master);
        noise = makeNoise(ctx);
        api.ready = true;
        for (const [name, url] of [['neigh', neighUrl], ['cheer', cheerUrl]]) {
          ctx.decodeAudioData(bytesOf(url)).then((b) => { samples[name] = b; }, () => {});
        }
        if (musicOn) { startMusic(); fadeMusic(1.5); }
      } catch { ctx = null; }
    },
    setMusic(on) {
      musicOn = !!on;
      savePref(musicOn);
      if (ctx) {
        if (musicOn) startMusic();
        fadeMusic();
        if (!musicOn) stopMusicSoon();
      }
      for (const fn of listeners) fn(musicOn);
    },
    onMusicChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    setRacing(on) {
      if (racing === !!on) return;
      racing = !!on;
      fadeMusic(0.8);
    },
    play(type) { api.handle([{ type }]); },
    handle(events) {
      if (!ctx) return;
      for (const e of events) {
        try { (SOUNDS[e.type] || (() => {}))(e); } catch { /* never let sound break the game */ }
      }
    },
  };

  function tone(freq, dur, { type = 'sine', vol = 0.3, to = null, delay = 0 } = {}) {
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(sfx); o.start(t); o.stop(t + dur + 0.02);
  }
  function thud(freq, dur, vol) {
    const t = ctx.currentTime;
    const s = ctx.createBufferSource(); s.buffer = noise;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq;
    const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f).connect(g).connect(sfx); s.start(t); s.stop(t + dur);
  }
  // a recording; a slightly different pitch each time so repeats don't sound copied
  function sample(name, { vol = 1, delay = 0, rate = 1 } = {}) {
    const buf = samples[name];
    if (!buf) return;
    const s = ctx.createBufferSource(); s.buffer = buf;
    s.playbackRate.value = rate * (0.94 + Math.random() * 0.12);
    const g = ctx.createGain(); g.gain.value = vol;
    s.connect(g).connect(sfx);
    s.start(ctx.currentTime + delay);
  }
  const SOUNDS = {
    key: () => tone(1400 + Math.random() * 300, 0.03, { type: 'triangle', vol: 0.05 }),       // soft click
    back: () => tone(700, 0.04, { type: 'triangle', vol: 0.05 }),
    wrong: () => tone(160, 0.06, { type: 'square', vol: 0.05 }),
    typo: () => { thud(220, 0.4, 1.2); tone(320, 0.35, { type: 'sine', vol: 0.3, to: 90 }); },  // bonk
    fixed: () => tone(300, 0.5, { type: 'triangle', vol: 0.2, to: 900 }),
    stomp: () => thud(380, 0.08, 0.35),
    beep: () => tone(660, 0.15, { type: 'square', vol: 0.12 }),
    // and they're off: the horse whinnies and the stands roar
    go: () => { tone(990, 0.4, { type: 'square', vol: 0.15 }); sample('neigh', { vol: 0.9, delay: 0.05 }); sample('cheer', { vol: 0.45, delay: 0.1 }); },
    // you crossed the line: fanfare, a proud neigh and a big cheer
    finish: () => {
      [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.25, { type: 'triangle', vol: 0.2, delay: i * 0.12 }));
      sample('cheer', { vol: 0.9 }); sample('neigh', { vol: 0.8, delay: 0.35, rate: 1.05 });
    },
    neigh: () => sample('neigh', { vol: 0.8 }),
    cheer: () => sample('cheer', { vol: 0.8 }),
  };
  return api;
}
