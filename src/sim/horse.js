import { LEGS, ACTIONS, HORSE, LINK1, LINK2, HIP_DROP, standY } from './config.js';

const H = HORSE;

// --- tiny quaternion helpers (x, y, z, w) ---
export function qmul(a, b) {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  };
}
export function qrot(q, v) {
  const { x, y, z, w } = q;
  const ix = w * v.x + y * v.z - z * v.y, iy = w * v.y + z * v.x - x * v.z;
  const iz = w * v.z + x * v.y - y * v.x, iw = -x * v.x - y * v.y - z * v.z;
  return {
    x: ix * w + iw * -x + iy * -z - iz * -y,
    y: iy * w + iw * -y + iz * -x - ix * -z,
    z: iz * w + iw * -z + ix * -y - iy * -x,
  };
}
export function qaxis(ax, ay, az, angle) {
  const s = Math.sin(angle / 2);
  return { x: ax * s, y: ay * s, z: az * s, w: Math.cos(angle / 2) };
}

// Two-link leg solver: hoof at (x forward, reach down) from the hip -> joint angles.
export function legAngles(x, reach) {
  const max = LINK1 + LINK2 - 0.005;
  let r = Math.hypot(x, reach);
  if (r > max) { x *= max / r; reach *= max / r; r = max; }
  const bend = Math.PI - Math.acos((LINK1 * LINK1 + LINK2 * LINK2 - r * r) / (2 * LINK1 * LINK2));
  const lead = Math.acos((LINK1 * LINK1 + r * r - LINK2 * LINK2) / (2 * LINK1 * r));
  return { hip: Math.atan2(x, reach) + lead, knee: -bend };
}

// Parts that are rigidly part of the torso body (drawn, and given colliders).
const FIXED_PARTS = [
  { name: 'neck', size: [0.26, 0.62, 0.22], offset: [0.82, 0.42, 0], tilt: -0.6 },
  { name: 'head', size: [0.5, 0.24, 0.22], offset: [1.14, 0.72, 0], tilt: -0.5 },
];

const LEG_OFFSET = {
  FL: [H.hipX, -H.hipZ], FR: [H.hipX, H.hipZ],
  BL: [-H.hipX, -H.hipZ], BR: [-H.hipX, H.hipZ],
};

function aim(L, x, reach) {
  const a = legAngles(x, reach);
  L.hip.configureMotorPosition(a.hip, H.hipStiffness, H.hipDamping);
  L.knee.configureMotorPosition(a.knee, H.kneeStiffness, H.kneeDamping);
}

export function createHorse(RAPIER, world, { index, z, x = 0 }) {
  // A horse's own parts never collide with each other, only with the world and other horses.
  const bit = 1 << (index + 1);
  const groups = (bit << 16) | (0xffff & ~bit);

  const bodies = [];
  const y0 = standY();
  const stand = legAngles(0, H.standReach);
  const torso = world.createRigidBody(
    RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y0, z)
      .setLinearDamping(H.linearDamping).setAngularDamping(H.angularDamping).setCanSleep(true));
  bodies.push(torso);
  const [tx, ty, tz] = H.torsoHalf;
  world.createCollider(RAPIER.ColliderDesc.cuboid(tx, ty, tz).setMass(H.torsoMass)
    .setFriction(0.6).setCollisionGroups(groups), torso);
  // low ballast: the toy is bottom-heavy
  world.createCollider(RAPIER.ColliderDesc.ball(0.12).setTranslation(H.ballastX, H.ballastY, 0)
    .setMass(H.ballastMass).setFriction(0.6).setCollisionGroups(groups), torso);
  for (const p of FIXED_PARTS) {
    world.createCollider(RAPIER.ColliderDesc.cuboid(p.size[0] / 2, p.size[1] / 2, p.size[2] / 2)
      .setTranslation(...p.offset).setRotation(qaxis(0, 0, 1, p.tilt))
      .setMass(4).setFriction(0.6).setCollisionGroups(groups), torso);
  }

  const legs = {};
  for (const name of LEGS) {
    const [ox, oz] = LEG_OFFSET[name];
    const hipY = y0 - HIP_DROP;
    const hx = x + ox, hz = z + oz;
    const a1 = stand.hip, a2 = stand.hip + stand.knee; // absolute segment angles
    const kx = hx + Math.sin(a1) * H.upperLen, ky = hipY - Math.cos(a1) * H.upperLen;
    const upper = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
      .setTranslation((hx + kx) / 2, (hipY + ky) / 2, hz).setRotation(qaxis(0, 0, 1, a1)).setCanSleep(true));
    world.createCollider(RAPIER.ColliderDesc.cuboid(H.legHalfWidth, H.upperLen / 2 - 0.02, H.legHalfWidth)
      .setMass(H.upperMass).setFriction(0.5).setCollisionGroups(groups), upper);
    const lower = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(kx + Math.sin(a2) * H.lowerLen / 2, ky - Math.cos(a2) * H.lowerLen / 2, hz)
      .setRotation(qaxis(0, 0, 1, a2)).setCanSleep(true));
    world.createCollider(RAPIER.ColliderDesc.cuboid(H.legHalfWidth * 0.8, H.lowerLen / 2 - 0.02, H.legHalfWidth * 0.8)
      .setMass(H.lowerMass * 0.5).setFriction(0.5).setCollisionGroups(groups), lower);
    const hoof = world.createCollider(RAPIER.ColliderDesc.ball(H.hoofRadius)
      .setTranslation(0, -(LINK2 - H.lowerLen / 2), 0)
      .setMass(H.lowerMass * 0.5).setFriction(H.idleFriction)
      .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
      .setCollisionGroups(groups), lower);
    bodies.push(upper, lower);

    const axis = { x: 0, y: 0, z: 1 };
    const hip = world.createImpulseJoint(RAPIER.JointData.revolute(
      { x: ox, y: -HIP_DROP, z: oz }, { x: 0, y: H.upperLen / 2, z: 0 }, axis), torso, upper, true);
    const knee = world.createImpulseJoint(RAPIER.JointData.revolute(
      { x: 0, y: -H.upperLen / 2, z: 0 }, { x: 0, y: H.lowerLen / 2, z: 0 }, axis), upper, lower, true);
    hip.setContactsEnabled(false); knee.setContactsEnabled(false);
    hip.configureMotorModel(RAPIER.MotorModel.ForceBased); knee.configureMotorModel(RAPIER.MotorModel.ForceBased);
    hip.setLimits(-1.3, 1.8); knee.setLimits(-2.4, 0.05);
    legs[name] = { upper, lower, hoof, hip, knee, state: 'down', phase: 'idle', t: 0 };
    aim(legs[name], 0, H.standReach);
  }

  let glide = 0;
  const horse = {
    index, laneZ: z, torso, legs, bodies,
    get distance() { return torso.translation().x; },
    get lateral() { return torso.translation().z; },
    get heading() { const f = qrot(torso.rotation(), { x: 1, y: 0, z: 0 }); return Math.atan2(f.z, f.x); },
    get upDot() { return qrot(torso.rotation(), { x: 0, y: 1, z: 0 }).y; },
    get parts() {
      const t = torso.translation(), r = torso.rotation();
      const out = [{ name: 'torso', size: [tx * 2, ty * 2, tz * 2], position: [t.x, t.y, t.z], quaternion: [r.x, r.y, r.z, r.w] }];
      for (const p of FIXED_PARTS) {
        const o = qrot(r, { x: p.offset[0], y: p.offset[1], z: p.offset[2] });
        const q = qmul(r, qaxis(0, 0, 1, p.tilt));
        out.push({ name: p.name, size: p.size, position: [t.x + o.x, t.y + o.y, t.z + o.z], quaternion: [q.x, q.y, q.z, q.w] });
      }
      for (const name of LEGS) {
        for (const seg of ['upper', 'lower']) {
          const b = legs[name][seg], bt = b.translation(), br = b.rotation();
          const len = seg === 'upper' ? H.upperLen : H.lowerLen + H.hoofRadius;
          const w = seg === 'upper' ? H.legHalfWidth * 2 : H.legHalfWidth * 1.6;
          out.push({ name: `${name}_${seg}`, size: [w, len, w], position: [bt.x, bt.y, bt.z], quaternion: [br.x, br.y, br.z, br.w] });
        }
      }
      return out;
    },
    taps: 0,
    get legState() { const o = {}; for (const n of LEGS) o[n] = legs[n].state; return o; },
    // A leg command. The horse does not know or care where it came from.
    command(leg, action) {
      const L = legs[leg];
      if (!L || !ACTIONS.includes(action)) return false;
      horse.taps++;
      for (const b of bodies) b.wakeUp();
      if (action === 'lift' && L.state === 'down') {
        L.state = 'lifted'; L.phase = 'idle';
        aim(L, H.liftX, H.standReach - H.liftRise);
        horse.events.push('lift');
      } else if (action === 'stomp' && L.state === 'lifted') {
        L.state = 'down'; L.phase = 'push'; L.t = 0;
        horse.events.push('stomp');
      }
      return true;
    },
    events: [],
    update(dt) {
      let kicking = false;
      for (const n of LEGS) {
        const L = legs[n];
        if (L.phase === 'push') {
          kicking = true;
          L.t += dt;
          const k = Math.min(1, L.t / H.pushTime);
          aim(L, H.plantX + (H.pushX - H.plantX) * k, H.standReach + H.press);
          if (k >= 1) { L.phase = 'recover'; L.t = 0; }
        } else if (L.phase === 'recover') {
          L.t += dt;
          const k = Math.min(1, L.t / H.recoverTime);
          aim(L, H.pushX * (1 - k), H.standReach);
          if (k >= 1) L.phase = 'idle';
        }
      }
      glide = kicking ? H.glideTail : Math.max(0, glide - dt);
      for (const n of LEGS) {
        const L = legs[n];
        const f = L.phase === 'push' ? H.kickFriction
          : (glide > 0 || L.phase === 'recover') ? H.glideFriction : H.idleFriction;
        if (f !== L.friction) { L.friction = f; L.hoof.setFriction(f); }
      }
    },
    destroy() { for (const b of bodies) world.removeRigidBody(b); },
  };
  return horse;
}
