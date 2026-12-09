import { createRace } from '../../client/sim/race.js';
import { LEGS, ACTIONS } from '../../client/sim/config.js';
import { carefulWalk, stepFor, mulberry32 } from '../helpers/gait.js';

const partY = (h, name) => h.parts.find(p => p.name === name).position[1];

test('lift raises the hoof and marks the leg lifted', async () => {
  const race = await createRace({ countdown: 0 });
  const h = race.horses[0];
  stepFor(race, 0.5);
  const before = partY(h, 'FL_lower');
  race.horses[0].command('FL', 'lift');
  stepFor(race, 0.3);
  expect(h.legState.FL).toBe('lifted');
  expect(partY(h, 'FL_lower') - before).toBeGreaterThanOrEqual(0.15);
});

test('stomp without lift does not move the horse', async () => {
  const race = await createRace({ countdown: 0 });
  const h = race.horses[0];
  for (let i = 0; i < 20; i++) { race.horses[0].command('FL', 'stomp'); stepFor(race, 0.1); }
  expect(Math.abs(h.distance)).toBeLessThan(0.05);
  expect(h.legState.FL).toBe('down');
});

test('unknown legs and actions are ignored', async () => {
  const race = await createRace({ countdown: 0 });
  race.horses[0].command('XX', 'lift'); race.horses[0].command('FL', 'fly');
  expect(race.horses[0].taps).toBe(0);
  expect(race.horses[0].legState.FL).toBe('down');
});

test('one full careful cycle moves the horse forward 1.0 to 2.2 m', async () => {
  const race = await createRace({ countdown: 0 });
  const h = race.horses[0];
  const r = carefulWalk(race, 0, { until: 1000, maxSeconds: 1000, maxTaps: 8 });
  stepFor(race, 1);
  expect(r.taps).toBe(8);
  expect(h.taps).toBe(8);
  expect(h.distance).toBeGreaterThan(1.0);
  expect(h.distance).toBeLessThan(2.2);
  expect(h.upDot).toBeGreaterThan(0.9);
});

test('careful walking covers 100 m in 400 to 650 taps without falling', async () => {
  const race = await createRace({ countdown: 0 });
  const r = carefulWalk(race, 0, { until: 100, maxSeconds: 400 });
  expect(race.horses[0].distance).toBeGreaterThanOrEqual(100);
  expect(r.fell).toBe(false);
  expect(r.taps).toBeGreaterThanOrEqual(400);
  expect(r.taps).toBeLessThanOrEqual(650);
  expect(Math.abs(race.horses[0].lateral - race.horses[0].laneZ)).toBeLessThan(1.5);
});

test('mashing random leg keys makes the horse fall within 10 s', async () => {
  let falls = 0;
  for (let seed = 1; seed <= 5; seed++) {
    const race = await createRace({ countdown: 0 });
    const rnd = mulberry32(seed);
    let minUp = 1;
    for (let i = 0; i < 200; i++) {
      race.horses[0].command(LEGS[Math.floor(rnd() * 4)], ACTIONS[Math.floor(rnd() * 2)]);
      stepFor(race, 0.05, () => { minUp = Math.min(minUp, race.horses[0].upDot); });
    }
    if (minUp < 0.5) falls++;
  }
  expect(falls).toBeGreaterThanOrEqual(4);
});

test('commands to one horse do not move the other', async () => {
  const race = await createRace({ horseCount: 2 });
  carefulWalk(race, 0, { until: 5, maxSeconds: 60 });
  expect(race.horses[0].distance).toBeGreaterThanOrEqual(5);
  expect(Math.abs(race.horses[1].distance)).toBeLessThan(0.2);
});
