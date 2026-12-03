import { DT } from '../../client/sim/config.js';

export function stepFor(race, seconds, each) {
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i++) { race.step(); if (each) each(); }
}

const ORDER = ['BL', 'FL', 'BR', 'FR'];

// A careful player: one leg at a time, lift, wait, stomp, wait.
export function carefulWalk(race, horseIndex, { until, maxSeconds, maxTaps = Infinity }) {
  const h = () => race.horses[horseIndex];
  let taps = 0, seconds = 0, fell = false, i = 0;
  const watch = () => { if (h().upDot < 0.5) fell = true; };
  while (h().distance < until && seconds < maxSeconds && taps < maxTaps) {
    let leg = ORDER[i++ % 4];
    // A careful player steers: kicking with the left legs turns the horse right, and the reverse.
    const want = Math.max(-0.25, Math.min(0.25, -0.3 * (h().lateral - h().laneZ)));
    const err = h().heading - want;
    if (err > 0.06) leg = leg[0] + 'R';
    else if (err < -0.06) leg = leg[0] + 'L';
    race.command(horseIndex, leg, 'lift'); taps++;
    stepFor(race, 0.15, watch);
    race.command(horseIndex, leg, 'stomp'); taps++;
    stepFor(race, 0.15, watch);
    seconds += 0.3;
  }
  return { taps, seconds, fell };
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
