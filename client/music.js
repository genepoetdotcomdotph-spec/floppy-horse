// An original, upbeat "hoedown" loop played from synth notes (no music file, nothing to license).
// scheduleBar() plays one bar into any Web Audio context, so the same tune can be rendered offline.
export const BPM = 136;
const STEP = 60 / BPM / 4;            // one 16th note, in seconds
export const BAR = STEP * 16;
export const LOOP_BARS = 8;

const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

// C  F  C  G  Am  F  G  C
const ROOTS = [48, 41, 48, 43, 45, 41, 43, 48];
const CHORDS = {
  48: [60, 64, 67], 41: [60, 65, 69], 43: [62, 67, 71], 45: [60, 64, 69],
};
// the tune, one note per 8th (0 = rest)
const MELODY = [
  [76, 79, 76, 72, 74, 76, 79, 0],
  [81, 79, 77, 81, 79, 77, 76, 74],
  [76, 0, 79, 0, 84, 0, 79, 76],
  [74, 76, 74, 71, 67, 0, 0, 0],
  [72, 76, 81, 76, 72, 76, 81, 83],
  [84, 81, 77, 81, 84, 0, 81, 0],
  [83, 81, 79, 77, 76, 74, 71, 74],
  [72, 0, 67, 0, 72, 0, 0, 0],
];
const KICK = [0, 3, 8, 11];             // a galloping kick
const SNARE = [4, 12];

function note(ctx, out, t, freq, dur, { type = 'square', vol = 0.1, attack = 0.005, cutoff = null } = {}) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let node = o.connect(g);
  if (cutoff) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cutoff; node = g.connect(f); }
  node.connect(out);
  o.start(t); o.stop(t + dur + 0.02);
}

function hit(ctx, out, t, noise, { freq, type, dur, vol }) {
  const s = ctx.createBufferSource(); s.buffer = noise;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(out);
  s.start(t); s.stop(t + dur + 0.02);
}

function kick(ctx, out, t) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
  g.gain.setValueAtTime(0.55, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
  o.connect(g).connect(out); o.start(t); o.stop(t + 0.2);
}

// Plays bar number `bar` (it loops every LOOP_BARS) starting at time t.
export function scheduleBar(ctx, out, bar, t, noise) {
  const i = ((bar % LOOP_BARS) + LOOP_BARS) % LOOP_BARS;
  const root = ROOTS[i];
  for (let s = 0; s < 16; s++) {
    const at = t + s * STEP;
    if (KICK.includes(s)) kick(ctx, out, at);
    if (SNARE.includes(s)) hit(ctx, out, at, noise, { freq: 1800, type: 'bandpass', dur: 0.12, vol: 0.35 });
    if (s % 2 === 0) hit(ctx, out, at, noise, { freq: 7000, type: 'highpass', dur: 0.03, vol: s % 4 === 2 ? 0.12 : 0.06 });
    // oom-pah bass: root and fifth
    if (s % 4 === 0) note(ctx, out, at, hz(s % 8 === 0 ? root : root + 7), STEP * 3, { type: 'triangle', vol: 0.32 });
    // guitar-like chord "chick" on the off-beats
    if (s % 4 === 2) for (const m of CHORDS[root]) note(ctx, out, at, hz(m), STEP * 1.2, { type: 'square', vol: 0.025, cutoff: 2600 });
  }
  MELODY[i].forEach((m, k) => {
    if (m) note(ctx, out, t + k * STEP * 2, hz(m), STEP * 1.7, { type: 'square', vol: 0.06, cutoff: 3800 });
  });
}

export function makeNoise(ctx) {
  const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.5), ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}
