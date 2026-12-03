import { createRace } from '../../client/sim/race.js';
import { DT } from '../../client/sim/config.js';

test('untouched horses are still standing after 30 s', async () => {
  const race = await createRace({ horseCount: 2 });
  for (let i = 0; i < 30 / DT; i++) race.step();
  for (const h of race.horses) {
    expect(h.upDot).toBeGreaterThan(0.95);
    expect(Math.abs(h.distance)).toBeLessThan(0.2);
    expect(h.parts.find(p => p.name === 'torso').position[1]).toBeGreaterThan(1.0);
  }
});

test('horses start side by side in their lanes', async () => {
  const race = await createRace({ horseCount: 2 });
  expect(race.horses.map(h => h.lateral)).toEqual([-2, 2]);
  const three = await createRace({ horseCount: 3, countdown: 0 });
  expect(three.horses.map(h => h.lateral)).toEqual([-4, 0, 4]);
});

test('parts list covers body and all leg segments', async () => {
  const race = await createRace({ countdown: 0 });
  const names = race.horses[0].parts.map(p => p.name);
  for (const n of ['torso','neck','head','FL_upper','FL_lower','FR_upper','FR_lower','BL_upper','BL_lower','BR_upper','BR_lower'])
    expect(names).toContain(n);
});
