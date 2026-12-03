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
    world.createCollider(RAPIER.ColliderDesc.cuboid(len / 2, 0.6, 0.1)
      .setTranslation(midX, 0.6, s * (halfWidth + 0.1)).setFriction(0.2).setCollisionGroups(envGroups), fixed);
  }
  for (const [xx] of [[TRACK.startX - 0.1], [TRACK.endX + 0.1]]) {
    world.createCollider(RAPIER.ColliderDesc.cuboid(0.1, 0.6, halfWidth)
      .setTranslation(xx, 0.6, 0).setCollisionGroups(envGroups), fixed);
  }

  const race = {
    world, horses: [], halfWidth,
    command(horseIndex, leg, action) {
      const h = race.horses[horseIndex];
      if (h) h.command(leg, action);
    },
    getUpTap(horseIndex) {
      const h = race.horses[horseIndex];
      if (h) h.getUpTap();
    },
    step() {
      for (const h of race.horses) h.update(DT);
      world.step();
    },
  };
  for (let i = 0; i < horseCount; i++) {
    race.horses.push(createHorse(RAPIER, world, { index: i, z: laneZ(i, horseCount) }));
  }
  return race;
}
