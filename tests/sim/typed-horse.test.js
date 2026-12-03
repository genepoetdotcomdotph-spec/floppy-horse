import { createRace, laneZ } from '../../client/sim/race.js';
import { stepFor } from '../helpers/gait.js';

// type n letters of a text of `total` at `rate` letters per second, calling each() every physics step
function typeLetters(race, h, { from = 0, n, total = 120, rate = 8, each }) {
  for (let i = from + 1; i <= from + n; i++) {
    h.setLead((i / total) * 100);
    h.step();
    stepFor(race, 1 / rate, each);
  }
}

test('typing steps plus lead carry the horse to 100 m without falling', async () => {
  const race = await createRace();
  const h = race.horses[0];
  let minUp = 1;
  const each = () => { minUp = Math.min(minUp, h.upDot); };
  typeLetters(race, h, { n: 120, each });
  stepFor(race, 2, each);
  expect(Math.abs(h.distance - 100)).toBeLessThan(1.5);
  expect(minUp).toBeGreaterThan(0.9);
  expect(h.fallen).toBe(false);
});

test('flop topples the horse within 1 s', async () => {
  const race = await createRace();
  const h = race.horses[0];
  typeLetters(race, h, { n: 36 }); // 30 m
  h.flop();
  expect(h.fallen).toBe(true);
  let minUp = 1;
  stepFor(race, 1, () => { minUp = Math.min(minUp, h.upDot); });
  expect(minUp).toBeLessThan(0.5);
  expect(h.fallen).toBe(true);
});

test('rise(1200) stands it at the lead spot in 1.2 s', async () => {
  const race = await createRace();
  const h = race.horses[0];
  typeLetters(race, h, { n: 36 });
  h.flop();
  stepFor(race, 1.5);
  h.rise(1200);
  expect(h.gettingUp).toBe(true);
  stepFor(race, 1.25);
  expect(h.upDot).toBeGreaterThan(0.9);
  expect(Math.abs(h.distance - 30)).toBeLessThan(0.5);
  expect(h.fallen).toBe(false);
  expect(h.gettingUp).toBe(false);
  // and it carries on typing fine afterwards
  typeLetters(race, h, { from: 36, n: 24 });
  stepFor(race, 1);
  expect(Math.abs(h.distance - 50)).toBeLessThan(1.5);
  expect(h.upDot).toBeGreaterThan(0.9);
});

test('lead is off while flopped', async () => {
  const race = await createRace();
  const h = race.horses[0];
  typeLetters(race, h, { n: 12 }); // 10 m
  h.flop();
  stepFor(race, 1);
  const x = h.distance;
  h.setLead(30);
  let ahead = -Infinity;
  stepFor(race, 2, () => { ahead = Math.max(ahead, h.distance - x); });
  // it may tumble about, but it is never dragged toward the lead 20 m ahead
  expect(ahead).toBeLessThan(0.5);
  expect(h.fallen).toBe(true);
});

test('a horse is never pulled past its lead', async () => {
  const race = await createRace();
  const h = race.horses[0];
  let over = -Infinity, lead = 0;
  const each = () => { over = Math.max(over, h.distance - lead); };
  for (let i = 1; i <= 60; i++) {
    lead = (i / 120) * 100;
    h.setLead(lead); h.step();
    stepFor(race, 1 / 8, each);
  }
  stepFor(race, 3, each);
  expect(over).toBeLessThanOrEqual(0.6);
});

test('standing still with no typing stays put for 30 s', async () => {
  const race = await createRace();
  const h = race.horses[0];
  stepFor(race, 30);
  expect(h.upDot).toBeGreaterThan(0.95);
  expect(Math.abs(h.distance)).toBeLessThan(0.2);
  expect(h.fallen).toBe(false);
});

test('horseCount 1 in lane 4 of 6 sits at the right z', async () => {
  const race = await createRace({ laneOf: () => 4, lanes: 6 });
  expect(race.horses).toHaveLength(1);
  expect(race.horses[0].lateral).toBe(laneZ(4, 6));
  stepFor(race, 2);
  expect(Math.abs(race.horses[0].lateral - laneZ(4, 6))).toBeLessThan(0.1);
});

test('the old mash get-up and race leg commands are gone', async () => {
  const race = await createRace();
  expect(race.command).toBeUndefined();
  expect(race.getUpTap).toBeUndefined();
  expect(race.horses[0].getUpTap).toBeUndefined();
});
