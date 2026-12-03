import RAPIER from '@dimforge/rapier3d-compat';
import { DT, TRACK } from './config.js';
import { createHorse } from './horse.js';

let ready = null;

export function laneZ(i, n) { return (i - (n - 1) / 2) * TRACK.laneWidth; }

export async function createRace({ horseCount = 2, countdown = 3 } = {}) {
  await (ready ??= RAPIER.init());
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = DT;
  world.numSolverIterations = 12;

  const envGroups = (1 << 16) | 0xffff;
  const len = TRACK.endX - TRACK.startX, midX = (TRACK.endX + TRACK.startX) / 2;
  const halfWidth = laneZ(horseCount - 1, horseCount) + TRACK.railOffset;
  const fixed = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  world.createCollider(RAPIER.ColliderDesc.cuboid(len / 2 + 20, 1, halfWidth + 20)
    .setTranslation(midX, -1, 0).setFriction(3).setCollisionGroups(envGroups), fixed);
  for (const s of [-1, 1]) {
    world.createCollider(RAPIER.ColliderDesc.cuboid(len / 2, 4, 0.1)
      .setTranslation(midX, 4, s * (halfWidth + 0.1)).setFriction(0.2).setCollisionGroups(envGroups), fixed);
  }
  for (const [xx] of [[TRACK.startX - 0.1], [TRACK.endX + 0.1]]) {
    world.createCollider(RAPIER.ColliderDesc.cuboid(0.1, 4, halfWidth)
      .setTranslation(xx, 4, 0).setCollisionGroups(envGroups), fixed);
  }

  const bounds = { minX: TRACK.startX - 5, maxX: TRACK.endX + 5, maxZ: halfWidth + 5 };
  let events = [];
  let lastGood = [];

  function collect() {
    race.horses.forEach((h, i) => {
      for (const type of h.events) events.push({ type, horse: i });
      h.events.length = 0;
    });
  }

  function spawn() {
    for (const h of race.horses) h.destroy();
    race.horses = [];
    for (let i = 0; i < horseCount; i++) {
      race.horses.push(createHorse(RAPIER, world, { index: i, z: laneZ(i, horseCount) }));
    }
    lastGood = race.horses.map(() => 0);
  }

  const race = {
    world, horses: [], halfWidth,
    phase: 'countdown', countdownLeft: countdown, time: 0, winner: null,
    reset() {
      spawn();
      events = [];
      race.time = 0; race.winner = null;
      race.countdownLeft = countdown;
      race.phase = countdown > 0 ? 'countdown' : 'running';
    },
    drainEvents() { const e = events; events = []; return e; },
    command(horseIndex, leg, action) {
      const h = race.horses[horseIndex];
      if (h && race.phase !== 'countdown' && h.finishTime === null) { h.command(leg, action); collect(); }
    },
    getUpTap(horseIndex) {
      const h = race.horses[horseIndex];
      if (h && race.phase !== 'countdown' && h.finishTime === null) { h.getUpTap(); collect(); }
    },
    step() {
      if (race.phase === 'countdown') {
        race.countdownLeft = Math.max(0, race.countdownLeft - DT);
        if (race.countdownLeft <= 1e-9) { race.countdownLeft = 0; race.phase = 'running'; events.push({ type: 'go' }); }
      } else if (race.phase === 'running') {
        race.time += DT;
      }
      for (const h of race.horses) h.update(DT);
      world.step();
      race.horses.forEach((h, i) => {
        // safety net: a horse flung out of the world goes back where it last was
        if (h.isLost(bounds)) {
          const fresh = createHorse(RAPIER, world, {
            index: i, z: laneZ(i, horseCount), x: Math.max(0, Math.min(TRACK.length, lastGood[i])) });
          fresh.taps = h.taps; fresh.finishTime = h.finishTime;
          h.destroy();
          race.horses[i] = h = fresh;
        } else if (h.isSane()) {
          lastGood[i] = h.distance;
        }
        if (race.phase === 'running' && h.finishTime === null && h.distance >= TRACK.length && h.isSane()) {
          h.finishTime = race.time;
          if (race.winner === null) race.winner = i;
          events.push({ type: 'finish', horse: i });
        }
      });
      collect();
      if (race.phase === 'running' && race.horses.every(h => h.finishTime !== null)) race.phase = 'finished';
    },
  };
  race.reset();
  return race;
}
