import { createRace } from '../../client/sim/race.js';
import { carefulWalk, stepFor } from '../helpers/gait.js';

test('commands are ignored during the 3 s countdown, then accepted', async () => {
  const race = await createRace();
  expect(race.phase).toBe('countdown');
  expect(race.countdownLeft).toBe(3);
  race.command(0, 'FL', 'lift');
  expect(race.horses[0].legState.FL).toBe('down');
  stepFor(race, 3.1);
  expect(race.phase).toBe('running');
  expect(race.drainEvents()).toContainEqual({ type: 'go' });
  race.command(0, 'FL', 'lift');
  expect(race.horses[0].legState.FL).toBe('lifted');
  expect(race.drainEvents()).toContainEqual({ type: 'lift', horse: 0 });
  expect(race.drainEvents()).toEqual([]);
});

test('time starts at GO', async () => {
  const race = await createRace();
  stepFor(race, 5);
  expect(race.time).toBeGreaterThan(1.9);
  expect(race.time).toBeLessThan(2.1);
});

test('first horse over 100 m wins; race finishes when both are over', async () => {
  const race = await createRace({ countdown: 0 });
  race.horses[1].debugTeleport(99.5);
  carefulWalk(race, 1, { until: 100, maxSeconds: 20 });
  stepFor(race, 0.1);
  expect(race.winner).toBe(1);
  expect(race.horses[1].finishTime).not.toBeNull();
  expect(race.horses[0].finishTime).toBeNull();
  expect(race.phase).toBe('running');
  expect(race.drainEvents()).toContainEqual({ type: 'finish', horse: 1 });
  race.horses[0].debugTeleport(99.5);
  carefulWalk(race, 0, { until: 100, maxSeconds: 20 });
  stepFor(race, 0.1);
  expect(race.phase).toBe('finished');
  expect(race.winner).toBe(1);
  expect(race.horses[0].finishTime).toBeGreaterThan(race.horses[1].finishTime);
  const t = race.time;
  stepFor(race, 1);
  expect(race.time).toBe(t);
});

test('a finished horse ignores further commands', async () => {
  const race = await createRace({ countdown: 0 });
  race.horses[0].debugTeleport(100.5);
  stepFor(race, 0.1);
  const taps = race.horses[0].taps;
  race.command(0, 'FL', 'lift'); race.getUpTap(0);
  expect(race.horses[0].taps).toBe(taps);
});

test('a horse can finish upside down', async () => {
  const race = await createRace({ countdown: 0 });
  const h = race.horses[0];
  h.debugTeleport(99.6);
  h.debugTopple();
  stepFor(race, 1.5);
  expect(h.finishTime).toBeNull();
  for (let i = 0; i < 20; i++) { h.torso.setLinvel({ x: 3, y: 0, z: 0 }, true); stepFor(race, 0.05); }
  expect(h.upDot).toBeLessThan(0.5);
  expect(h.finishTime).not.toBeNull();
});

test('reset gives a clean race', async () => {
  const fresh = await createRace();
  const count = fresh.world.bodies.len();
  const check = (race) => {
    expect(race.phase).toBe('countdown');
    expect(race.countdownLeft).toBe(3);
    expect(race.time).toBe(0);
    expect(race.winner).toBeNull();
    expect(race.world.bodies.len()).toBe(count);
    for (const h of race.horses) {
      expect(Math.abs(h.distance)).toBeLessThan(0.01);
      expect(h.fallen).toBe(false); expect(h.gettingUp).toBe(false);
      expect(h.finishTime).toBeNull(); expect(h.taps).toBe(0);
    }
    expect(race.horses.map(h => h.lateral)).toEqual([-2, 2]);
  };
  const race = await createRace();
  stepFor(race, 1); race.reset(); check(race);            // during countdown
  stepFor(race, 5);
  race.horses[0].debugTopple(); stepFor(race, 2.5);
  while (!race.horses[0].gettingUp) { race.getUpTap(0); stepFor(race, 0.1); }
  race.reset(); check(race);                               // mid get-up
  stepFor(race, 3.2);
  race.horses[0].debugTeleport(100.5); race.horses[1].debugTeleport(100.5); stepFor(race, 0.2);
  expect(race.phase).toBe('finished');
  race.reset(); check(race);                               // after the finish
  stepFor(race, 3.2);
  race.command(0, 'FL', 'lift');
  expect(race.horses[0].legState.FL).toBe('lifted');
});

test.each([
  ['far below the ground', (b) => b.setTranslation({ x: 10, y: -50, z: -2 }, true)],
  ['NaN position', (b) => b.setTranslation({ x: NaN, y: 1, z: -2 }, true)],
  ['far past the end of the track', (b) => b.setTranslation({ x: 500, y: 1.3, z: -2 }, true)],
])('a horse thrown out of the world (%s) is put back standing, not ahead', async (_, wreck) => {
  const race = await createRace({ countdown: 0 });
  const h = () => race.horses[0];
  carefulWalk(race, 0, { until: 10, maxSeconds: 60 });
  stepFor(race, 1.5);
  const x = h().distance;
  wreck(h().torso);
  stepFor(race, 1.5);
  expect(h().upDot).toBeGreaterThan(0.9);
  expect(h().distance).toBeGreaterThan(x - 2);
  expect(h().distance).toBeLessThanOrEqual(x + 0.3);
  expect(Math.abs(h().lateral - -2)).toBeLessThan(0.3);
  expect(Number.isFinite(race.horses[1].distance)).toBe(true);
});

test('horses can bump each other', async () => {
  const race = await createRace({ countdown: 0 });
  const z1 = race.horses[1].lateral;
  for (let i = 0; i < 40; i++) { race.horses[0].torso.setLinvel({ x: 0, y: 0, z: 5 }, true); stepFor(race, 0.05); }
  stepFor(race, 1);
  expect(Math.abs(race.horses[1].lateral - z1)).toBeGreaterThan(0.1);
});

test('rails keep horses on the track', async () => {
  const race = await createRace({ countdown: 0 });
  for (let i = 0; i < 60; i++) { race.horses[0].torso.setLinvel({ x: 0, y: 0, z: -5 }, true); stepFor(race, 0.05); }
  expect(race.horses[0].lateral).toBeGreaterThan(-2 - 1.5 - 1.0);
});

test('three horses race', async () => {
  const race = await createRace({ horseCount: 3, countdown: 0 });
  race.command(2, 'FL', 'lift');
  stepFor(race, 5);
  expect(race.horses).toHaveLength(3);
  expect(race.horses[2].legState.FL).toBe('lifted');
  for (const h of race.horses) expect(h.upDot).toBeGreaterThan(0.8);
});
