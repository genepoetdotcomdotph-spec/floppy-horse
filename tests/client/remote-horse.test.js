import { createRemoteHorse } from '../../client/render/remote-horse.js';

const pose = (x, angle = 0) => [
  { name: 'torso', position: [x, 1, 0], quaternion: [0, Math.sin(angle / 2), 0, Math.cos(angle / 2)] },
  { name: 'head', position: [x + 1, 1.5, 0], quaternion: [0, 0, 0, 1] },
];
const torso = (parts) => parts.find(p => p.name === 'torso');

test('remote horse returns null before any pose', () => {
  expect(createRemoteHorse().sample(1000)).toBeNull();
});

test('remote horse interpolates between poses 100 ms behind', () => {
  const r = createRemoteHorse();
  r.push(pose(0, 0), 1000);
  r.push(pose(1, Math.PI / 2), 1066);
  r.push(pose(2, Math.PI / 2), 1132);
  const mid = r.sample(1133);                    // 100 ms behind: 1033, halfway between the first two
  expect(torso(mid).position[0]).toBeCloseTo(0.5, 2);
  const q = torso(mid).quaternion;
  expect(q[1]).toBeCloseTo(Math.sin(Math.PI / 8), 2);   // halfway turn
  expect(q[3]).toBeCloseTo(Math.cos(Math.PI / 8), 2);
  expect(mid.find(p => p.name === 'head').position[0]).toBeCloseTo(1.5, 2);
  expect(torso(r.sample(1000)).position[0]).toBe(0); // before the first pose: the first pose
});

test('remote horse holds its last pose when updates stop', () => {
  const r = createRemoteHorse();
  r.push(pose(0), 1000);
  r.push(pose(1), 1066);
  expect(torso(r.sample(1500)).position[0]).toBe(1);
  expect(torso(r.sample(9000)).position[0]).toBe(1);
  expect(r.lastAt).toBe(1066);
});

test('a pose with junk numbers is ignored', () => {
  const r = createRemoteHorse();
  r.push(pose(0), 1000);
  r.push([{ name: 'torso', position: [NaN, 1, 0], quaternion: [0, 0, 0, 1] }], 1066);
  r.push('nope', 1070);
  r.push([{ name: 'torso', position: [1, 2], quaternion: [0, 0, 0, 1] }], 1080);
  expect(torso(r.sample(2000)).position[0]).toBe(0);
});

test('poses arriving out of order are sorted by time', () => {
  const r = createRemoteHorse();
  r.push(pose(0), 1000);
  r.push(pose(2), 1200);
  r.push(pose(1), 1100);
  expect(torso(r.sample(1200)).position[0]).toBeCloseTo(1, 5);
});
