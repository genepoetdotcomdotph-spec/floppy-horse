import { createRace } from '../../client/sim/race.js';
import { stepFor } from '../helpers/gait.js';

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
