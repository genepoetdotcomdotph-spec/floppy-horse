import { createRace } from '../../client/sim/race.js';
import { LEGS } from '../../client/sim/config.js';
import { stepFor, mulberry32 } from '../helpers/gait.js';

test.each([
  [{ x: 20, y: 30, z: 0 }],
  [{ x: 60, y: 60, z: 0 }],
  [{ x: 200, y: 5, z: 0 }],
])('a horse flung with velocity %o never comes back further forward or finishes', async (v) => {
  const race = await createRace({ countdown: 0 });
  race.horses[0].debugTeleport(10);
  stepFor(race, 0.5);
  const x0 = race.horses[0].distance;
  for (const b of race.horses[0].bodies) b.setLinvel(v, true);
  stepFor(race, 10);
  const h = race.horses[0];
  expect(h.distance).toBeLessThanOrEqual(x0 + 0.5);
  expect(h.finishTime).toBeNull();
  expect(race.winner).toBeNull();
});

test.each([5, 52, 65])('a horse left sitting after mashing (seed %i) is upright or counts as fallen', async (seed) => {
  const rnd = mulberry32(seed);
  const race = await createRace({ countdown: 0 });
  const h = race.horses[0];
  const mashT = 1 + rnd() * 4;
  for (let t = 0; t < mashT; t += 0.12) { race.command(0, LEGS[Math.floor(rnd() * 4)], rnd() < 0.5 ? 'lift' : 'stomp'); stepFor(race, 0.12); }
  stepFor(race, 6);
  const standing = h.upDot > 0.9 && h.torso.translation().y > 0.9;
  expect(standing || h.fallen).toBe(true);
  if (!standing) {
    for (let i = 0; i < 25 && (h.fallen || h.gettingUp); i++) { race.getUpTap(0); stepFor(race, 0.2); }
    stepFor(race, 1);
    expect(h.upDot).toBeGreaterThan(0.9);
  }
});

test('a horse that rights itself mid-mash returns its legs to standing', async () => {
  const race = await createRace({ countdown: 0 });
  const h = race.horses[0];
  h.debugTopple({ roll: Math.PI / 2 });
  stepFor(race, 2.5);
  expect(h.fallen).toBe(true);
  for (let i = 0; i < 4; i++) { race.getUpTap(0); stepFor(race, 0.05); }
  h.debugRight();            // as if a lucky kick rolled it back onto its feet
  stepFor(race, 1.5);
  expect(h.fallen).toBe(false);
  stepFor(race, 5);
  expect(h.upDot).toBeGreaterThan(0.95);
  expect(h.torso.translation().y).toBeGreaterThan(1.1);
});
