import { createRace } from '../../client/sim/race.js';
import { LEGS } from '../../client/sim/config.js';
import { stepFor } from '../helpers/gait.js';

// Version 2: a typo flops the horse; fixing it calls rise(). There is no mashing to get up.

async function ledHorse(lead = 5) {
  const race = await createRace();
  const h = race.horses[0];
  h.setLead(lead);
  stepFor(race, 3);
  return { race, h };
}

test.each([
  ['on back', { roll: Math.PI, pitch: 0 }],
  ['on left side', { roll: -Math.PI / 2, pitch: 0 }],
  ['on right side', { roll: Math.PI / 2, pitch: 0 }],
  ['nose down', { roll: 0, pitch: -Math.PI / 2 }],
])('rise() stands it up from %s at the lead', async (_, pose) => {
  const { race, h } = await ledHorse(5);
  h.debugTopple(pose);
  h.flop();
  stepFor(race, 1);
  h.rise(1200);
  stepFor(race, 1.3);
  expect(h.fallen).toBe(false);
  expect(h.gettingUp).toBe(false);
  expect(h.upDot).toBeGreaterThan(0.9);
  expect(Math.abs(h.distance - 5)).toBeLessThan(0.5);
  for (const n of LEGS) expect(h.legState[n]).toBe('down');
  stepFor(race, 5);
  expect(h.upDot).toBeGreaterThan(0.9);
});

test('a horse knocked over without a typo gets itself back up', async () => {
  const { race, h } = await ledHorse(5);
  h.debugTopple();
  let rose = false;
  stepFor(race, 4, () => { if (h.gettingUp) rose = true; });
  expect(rose).toBe(true);
  expect(h.fallen).toBe(false);
  expect(h.upDot).toBeGreaterThan(0.9);
  expect(Math.abs(h.distance - 5)).toBeLessThan(0.5);
});

test('steps are ignored while flopped and while getting up', async () => {
  const { race, h } = await ledHorse(5);
  h.flop();
  const taps = h.taps;
  expect(h.step()).toBe(false);
  stepFor(race, 1);
  h.rise(1200);
  expect(h.step()).toBe(false);
  expect(h.taps).toBe(taps);
});

test('flop while getting up and a second rise are both ignored', async () => {
  const { race, h } = await ledHorse(5);
  h.flop();
  stepFor(race, 1);
  h.rise(1200);
  stepFor(race, 0.6);
  h.flop(); h.rise(1200);
  stepFor(race, 0.7);
  expect(h.gettingUp).toBe(false);
  expect(h.fallen).toBe(false);
  expect(h.upDot).toBeGreaterThan(0.9);
});

test('a flop sends a fall event and a rise sends a getup event', async () => {
  const { race, h } = await ledHorse(5);
  race.drainEvents();
  h.flop();
  stepFor(race, 0.5);
  expect(race.drainEvents()).toContainEqual({ type: 'fall', horse: 0 });
  h.rise(1200);
  stepFor(race, 0.1);
  expect(race.drainEvents()).toContainEqual({ type: 'getup', horse: 0 });
});
