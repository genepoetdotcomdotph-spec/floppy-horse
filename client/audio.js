// Tiny generated sound effects (no audio files). Starts on the first key press,
// because browsers only allow sound after the player has done something.
export function createAudio() {
  let ctx = null, master = null, noise = null;
  const api = {
    ready: false,
    start() {
      if (ctx) return;
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        ctx = new AC();
        master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination);
        noise = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
        const d = noise.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        api.ready = true;
      } catch { ctx = null; }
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
    o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.02);
  }
  function thud(freq, dur, vol) {
    const t = ctx.currentTime;
    const s = ctx.createBufferSource(); s.buffer = noise;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq;
    const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f).connect(g).connect(master); s.start(t); s.stop(t + dur);
  }
  const SOUNDS = {
    key: () => tone(1400 + Math.random() * 300, 0.03, { type: 'triangle', vol: 0.05 }),       // soft click
    back: () => tone(700, 0.04, { type: 'triangle', vol: 0.05 }),
    wrong: () => tone(160, 0.06, { type: 'square', vol: 0.05 }),
    typo: () => { thud(220, 0.4, 1.2); tone(320, 0.35, { type: 'sine', vol: 0.3, to: 90 }); },  // bonk
    fixed: () => tone(300, 0.5, { type: 'triangle', vol: 0.2, to: 900 }),
    stomp: () => thud(380, 0.08, 0.35),
    beep: () => tone(660, 0.15, { type: 'square', vol: 0.12 }),
    go: () => tone(990, 0.4, { type: 'square', vol: 0.15 }),
    finish: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.25, { type: 'triangle', vol: 0.2, delay: i * 0.12 })),
  };
  return api;
}
