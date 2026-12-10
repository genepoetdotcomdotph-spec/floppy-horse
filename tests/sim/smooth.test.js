// Drawing between physics ticks: the horse's screen position is blended between its last two ticks.
import { createRace } from '../../client/sim/race.js';

test('partsAt blends between the previous tick and now', async () => {
  const race = await createRace({ horseCount: 1 });
  const h = race.horses[0];
  expect(h.partsAt(0.5)).toEqual(h.parts);        // nothing remembered yet: just the current pose
  h.setLead(50);
  for (let i = 0; i < 90; i++) race.step();        // get moving
  const before = race.horses[0].parts;
  race.step();
  const horse = race.horses[0];
  const after = horse.parts;
  const torso = (list) => list.find(p => p.name === 'torso').position[0];
  expect(torso(after)).toBeGreaterThan(torso(before));
  expect(torso(horse.partsAt(0))).toBeCloseTo(torso(before), 6);
  expect(torso(horse.partsAt(1))).toBeCloseTo(torso(after), 6);
  expect(torso(horse.partsAt(0.5))).toBeCloseTo((torso(before) + torso(after)) / 2, 6);
  const q = horse.partsAt(0.5).find(p => p.name === 'torso').quaternion;
  expect(Math.hypot(...q)).toBeCloseTo(1, 6);     // still a proper rotation
  expect(horse.partsAt(0.5).map(p => p.name)).toEqual(after.map(p => p.name));
});
