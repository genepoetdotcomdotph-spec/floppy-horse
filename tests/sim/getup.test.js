import { createRace } from '../../client/sim/race.js';
import { LEGS } from '../../client/sim/config.js';
import { carefulWalk, stepFor } from '../helpers/gait.js';

async function toppled(opts) {
  const race = await createRace({ countdown: 0 });
  const h = race.horses[0];
  h.debugTopple(opts);
  return { race, h };
}
function mash(race, seconds = 6, gap = 0.2) {
  for (let t = 0; t < seconds && (race.horses[0].fallen || race.horses[0].gettingUp); t += gap) {
    race.getUpTap(0); stepFor(race, gap);
  }
}

test('a toppled horse reports fallen after about 1 s', async () => {
  const { race, h } = await toppled();
  stepFor(race, 0.5);
  expect(h.fallen).toBe(false);
  stepFor(race, 2.0);
  expect(h.fallen).toBe(true);
});

test('getUpTap does nothing to a standing horse', async () => {
  const race = await createRace({ countdown: 0 });
  const h = race.horses[0];
  for (let i = 0; i < 30; i++) { race.getUpTap(0); stepFor(race, 0.05); }
  expect(h.getUpMeter).toBe(0);
  expect(h.upDot).toBeGreaterThan(0.95);
});

test('15 taps at 5 per second stand the horse up where it fell', async () => {
  const race = await createRace({ countdown: 0 });
  const h = race.horses[0];
  carefulWalk(race, 0, { until: 5, maxSeconds: 60 });
  stepFor(race, 1);
  const x = h.distance;
  h.debugTopple();
  stepFor(race, 2.5);
  expect(h.fallen).toBe(true);
  let taps = 0, t = 0;
  while ((h.fallen || h.gettingUp) && t < 6) { if (h.fallen && !h.gettingUp) { race.getUpTap(0); taps++; } stepFor(race, 0.2); t += 0.2; }
  expect(taps).toBeGreaterThanOrEqual(14);
  expect(taps).toBeLessThanOrEqual(17);
  expect(h.fallen).toBe(false);
  expect(h.upDot).toBeGreaterThan(0.9);
  expect(h.distance).toBeLessThanOrEqual(x + 0.3);
  expect(h.distance).toBeGreaterThanOrEqual(x - 1.5);
  for (const n of LEGS) expect(h.legState[n]).toBe('down');
  expect(h.getUpMeter).toBe(0);
  stepFor(race, 10);
  expect(h.upDot).toBeGreaterThan(0.9);
});

test('meter drains if the player stops mashing', async () => {
  const { race, h } = await toppled();
  stepFor(race, 2.5);
  for (let i = 0; i < 7; i++) { race.getUpTap(0); stepFor(race, 0.05); }
  expect(h.getUpMeter).toBeGreaterThan(0.3);
  stepFor(race, 5);
  expect(h.getUpMeter).toBe(0);
  expect(h.fallen).toBe(true);
});

test.each([
  ['on back', { roll: Math.PI, pitch: 0 }],
  ['on left side', { roll: -Math.PI / 2, pitch: 0 }],
  ['on right side', { roll: Math.PI / 2, pitch: 0 }],
  ['nose down', { roll: 0, pitch: -Math.PI / 2 }],
])('get-up works from %s', async (_, pose) => {
  const { race, h } = await toppled(pose);
  stepFor(race, 3);
  // a bottom-heavy horse dropped on its nose may land on its feet by itself; that is fine
  if (pose.pitch === 0) expect(h.fallen).toBe(true);
  mash(race);
  expect(h.fallen).toBe(false);
  stepFor(race, 2);
  expect(h.upDot).toBeGreaterThan(0.9);
});

test('leg commands are ignored while getting up', async () => {
  const { race, h } = await toppled();
  stepFor(race, 2.5);
  while (!h.gettingUp) { race.getUpTap(0); stepFor(race, 0.1); }
  const taps = h.taps;
  race.command(0, 'FL', 'lift');
  expect(h.taps).toBe(taps);
  expect(h.legState.FL).toBe('down');
});

test('a horse can walk again after getting up', async () => {
  const { race, h } = await toppled();
  stepFor(race, 2.5);
  mash(race);
  stepFor(race, 1);
  const x = h.distance;
  const r = carefulWalk(race, 0, { until: x + 3, maxSeconds: 30 });
  expect(h.distance).toBeGreaterThanOrEqual(x + 3);
  expect(r.fell).toBe(false);
});
