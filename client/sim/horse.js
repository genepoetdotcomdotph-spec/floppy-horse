import { LEGS, ACTIONS, MAX_SANE_SPEED, HORSE, LINK1, LINK2, HIP_DROP, standY } from './config.js';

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
export function slerp(a, b, t) {
  let d = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w;
  let bx = b.x, by = b.y, bz = b.z, bw = b.w;
  if (d < 0) { d = -d; bx = -bx; by = -by; bz = -bz; bw = -bw; }
  let k0 = 1 - t, k1 = t;
  if (d < 0.9995) {
    const th = Math.acos(d), s = Math.sin(th);
    k0 = Math.sin((1 - t) * th) / s; k1 = Math.sin(t * th) / s;
  }
  const o = { x: a.x * k0 + bx * k1, y: a.y * k0 + by * k1, z: a.z * k0 + bz * k1, w: a.w * k0 + bw * k1 };
  const n = Math.hypot(o.x, o.y, o.z, o.w);
  return { x: o.x / n, y: o.y / n, z: o.z / n, w: o.w / n };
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

const legOffsets = () => ({
  FL: [H.hipX, -H.hipZ], FR: [H.hipX, H.hipZ],
  BL: [-H.hipX, -H.hipZ], BR: [-H.hipX, H.hipZ],
});

function aim(L, x, reach) {
  L.reach = null; L.shift = null;
  const a = legAngles(x, reach);
  L.hip.configureMotorPosition(a.hip, H.hipStiffness, H.hipDamping);
  L.knee.configureMotorPosition(a.knee, H.kneeStiffness, H.kneeDamping);
}

const DIAGONAL = { FL: 'BR', BR: 'FL', FR: 'BL', BL: 'FR' };

export function createHorse(RAPIER, world, { index, z, x = 0 }) {
  // A horse's own parts never collide with each other, only with the world and other horses.
  const bit = 1 << (index + 1);
  const groups = (bit << 16) | (0xffff & ~bit);

  const bodies = [];
  const LEG_OFFSET = legOffsets();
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

  let glide = 0, settle = 0;

  // canonical standing pose of every body, relative to the torso
  const home = bodies.map(b => {
    const t = b.translation(), r = b.rotation();
    return { b, off: { x: t.x - x, y: t.y - y0, z: t.z - z }, rot: { x: r.x, y: r.y, z: r.z, w: r.w } };
  });
  const ZERO = { x: 0, y: 0, z: 0 };
  function place(px, py, pz, R = { x: 0, y: 0, z: 0, w: 1 }) {
    for (const { b, off, rot } of home) {
      const o = qrot(R, off);
      b.setTranslation({ x: px + o.x, y: py + o.y, z: pz + o.z }, true);
      b.setRotation(qmul(R, rot), true);
      b.setLinvel(ZERO, true); b.setAngvel(ZERO, true);
    }
    standLegs();
  }
  function standLegs() {
    for (const n of LEGS) { const L = legs[n]; L.state = 'down'; L.phase = 'idle'; aim(L, 0, H.standReach); }
  }
  let stuckFor = 0, downFor = 0, rise = null, limpFor = 0, gait = 0;
  let lead = null, leadVel = 0, lastLead = null; // null: no lead rope, the legs alone move it
  const GAIT = ['BL', 'FL', 'BR', 'FR'];
  function limp(on) {
    for (const n of LEGS) {
      const L = legs[n];
      L.reach = null; L.shift = null;
      if (on) {
        L.hip.configureMotorPosition(0, 0, H.hipDamping * 0.05);
        L.knee.configureMotorPosition(0, 0, H.kneeDamping * 0.05);
      }
    }
    if (!on) standLegs();
  }
  // The lead rope: a horizontal spring toward the lead, a pull back to the lane centre,
  // and a nudge to face down the track. Only while standing.
  function lead_(dt) {
    const t = torso.translation(), v = torso.linvel(), w = torso.angvel();
    if (!totalMass) for (const b of bodies) totalMass += b.mass();
    // the speed it wants: keep up with the typing, but slow down in time to stop on the lead
    const gap = lead - t.x;
    const want = gap > 0 ? Math.min(Math.max(0, leadVel) + H.leadGain * gap, Math.sqrt(2 * H.leadBrake * gap)) : 0;
    let fx = totalMass * H.leadResponse * (want - v.x);
    if (gap <= 0) fx = Math.min(fx, 0);              // never pulled past the lead
    fx = Math.max(-H.leadMaxForce, Math.min(H.leadMaxForce, fx));
    const fz = H.laneStiffness * (z - t.z) - H.laneDamping * v.z;
    const ty = H.yawStiffness * horse.heading - H.yawDamping * w.y;
    if (Math.abs(fx) + Math.abs(fz) + Math.abs(ty) < 5) return;
    // spread over every part by weight, so the pull moves the whole horse and does not tip it
    for (const b of bodies) {
      const share = b.mass() / totalMass;
      b.applyImpulse({ x: fx * dt * share, y: 0, z: fz * dt * share }, true);
    }
    torso.applyTorqueImpulse({ x: 0, y: ty * dt, z: 0 }, true);
  }
  let totalMass = 0;
  function startRise(ms) {
    limpFor = 0;
    const t = torso.translation(), r = torso.rotation();
    horse.fallen = true; horse.gettingUp = true;
    rise = { t: 0, time: Math.max(0.05, ms / 1000), z, p0: { x: t.x, y: t.y, z: t.z }, q0: { x: r.x, y: r.y, z: r.z, w: r.w } };
    torso.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
    standLegs();
    horse.events.push('getup');
  }

  const horse = {
    index, laneZ: z, torso, legs, bodies,
    get distance() { return torso.translation().x; },
    get lateral() { return torso.translation().z; },
    get heading() { const f = qrot(torso.rotation(), { x: 1, y: 0, z: 0 }); return Math.atan2(f.z, f.x); },
    get upDot() { return qrot(torso.rotation(), { x: 0, y: 1, z: 0 }).y; },
    // Where every part was just before the last physics tick (see remember()), for smooth drawing.
    prevParts: null,
    remember() { horse.prevParts = horse.parts; },
    // The parts blended between the previous tick (alpha 0) and now (alpha 1). Frames rarely land
    // exactly on a physics tick, so drawing the in-between position keeps motion smooth on any screen.
    partsAt(alpha) {
      const cur = horse.parts, prev = horse.prevParts;
      if (!prev || prev.length !== cur.length || !(alpha < 1)) return cur;
      const a = Math.max(0, alpha), b = 1 - a;
      return cur.map((c, i) => {
        const p = prev[i];
        if (p.name !== c.name) return c;
        const [px, py, pz, pw] = p.quaternion; let [cx, cy, cz, cw] = c.quaternion;
        if (px * cx + py * cy + pz * cz + pw * cw < 0) { cx = -cx; cy = -cy; cz = -cz; cw = -cw; }   // shortest way round
        let qx = px * b + cx * a, qy = py * b + cy * a, qz = pz * b + cz * a, qw = pw * b + cw * a;
        const n = Math.hypot(qx, qy, qz, qw) || 1; qx /= n; qy /= n; qz /= n; qw /= n;
        return { name: c.name, size: c.size,
          position: [p.position[0] * b + c.position[0] * a, p.position[1] * b + c.position[1] * a, p.position[2] * b + c.position[2] * a],
          quaternion: [qx, qy, qz, qw] };
      });
    },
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
      if (!L || !ACTIONS.includes(action) || horse.gettingUp) return false;
      horse.taps++;
      for (const b of bodies) b.wakeUp();
      if (action === 'lift' && L.state === 'down') {
        L.state = 'lifted'; L.phase = 'raise'; L.t = 0;
        horse.events.push('lift');
      } else if (action === 'stomp' && L.state === 'lifted') {
        L.state = 'down'; L.phase = 'push'; L.t = 0;
        horse.events.push('stomp');
      }
      return true;
    },
    events: [],
    fallen: false, gettingUp: false,
    get lead() { return lead; },
    // The official typed distance. While standing, the horse is led toward it.
    setLead(px) { if (px === null || Number.isFinite(px)) lead = px; },
    // One correct letter: the next leg action of a four-beat walk.
    step() {
      if (horse.fallen || horse.gettingUp) return false;
      const leg = GAIT[Math.floor(gait / 2) % 4];
      const action = gait % 2 === 0 ? 'lift' : 'stomp';
      gait = (gait + 1) % 8;
      return horse.command(leg, action);
    },
    // A typo: let go of the lead, go limp and trip forward onto the nose.
    flop() {
      if (horse.fallen || horse.gettingUp) return;
      for (const b of bodies) b.wakeUp();
      horse.fallen = true; downFor = 0; stuckFor = 0; gait = 0;
      limpFor = H.flopLimp; limp(true);
      const t = torso.translation(), r = torso.rotation();
      const head = qrot(r, { x: FIXED_PARTS[1].offset[0], y: FIXED_PARTS[1].offset[1], z: 0 });
      torso.applyImpulseAtPoint({ x: H.flopImpulse * 0.6, y: -H.flopImpulse, z: 0 },
        { x: t.x + head.x, y: t.y + head.y, z: t.z + head.z }, true);
      horse.events.push('fall');
    },
    // Mistakes fixed: scramble up over ms, ending at the lead.
    rise(ms = H.getUpTime * 1000) {
      if (horse.gettingUp) return;
      startRise(ms);
    },
    finishTime: null,
    // Put the horse back on its feet at x in its own lane, as good as new.
    resetAt(px) {
      torso.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
      place(px, standY(), z);
      downFor = 0; glide = 0; rise = null; limpFor = 0;
      if (lead !== null) lead = px;
      lastLead = lead; leadVel = 0;
      horse.fallen = false; horse.gettingUp = false;
    },
    debugTeleport(px) { horse.resetAt(px); },
    // test hook: stand the horse upright where it is, without touching the fallen flag or leg targets
    debugRight() {
      const t = torso.translation();
      const saved = LEGS.map(n => legs[n]);
      for (const { b, off, rot } of home) {
        b.setTranslation({ x: t.x + off.x, y: standY() + off.y, z: t.z + off.z }, true);
        b.setRotation(rot, true); b.setLinvel(ZERO, true); b.setAngvel(ZERO, true);
      }
      return saved.length;
    },
    // True if any part has left the world or gone non-finite.
    // Grounded and moving at a believable speed: safe to remember as "last good".
    isSane() {
      const t = torso.translation(), v = torso.linvel();
      return t.y < 2.2 && Math.hypot(v.x, v.y, v.z) < 8;
    },
    isLost(bounds) {
      for (const b of bodies) {
        const t = b.translation();
        if (!Number.isFinite(t.x + t.y + t.z) || t.y < -5 || t.y > 30
          || t.x < bounds.minX || t.x > bounds.maxX || Math.abs(t.z) > bounds.maxZ) return true;
        const v = b.linvel();
        if (!Number.isFinite(v.x + v.y + v.z) || Math.hypot(v.x, v.y, v.z) > MAX_SANE_SPEED) return true;
      }
      return false;
    },
    debugTopple({ roll = Math.PI, pitch = 0 } = {}) {
      torso.setBodyType(RAPIER.RigidBodyType.Dynamic, true); rise = null;
      const t = torso.translation();
      place(t.x, 1.7, t.z, qmul(qaxis(1, 0, 0, roll), qaxis(0, 0, 1, pitch)));
      downFor = 0; limpFor = 0; horse.fallen = false; horse.gettingUp = false;
    },
    update(dt) {
      // --- fallen / get-up bookkeeping ---
      const ty_ = torso.translation().y;
      const down = horse.upDot < H.downUpDot || ty_ < H.downHeight;
      // how fast the lead is moving, averaged
      if (lead !== null && lastLead !== null) leadVel += ((lead - lastLead) / dt - leadVel) * Math.min(1, dt / H.leadVelTime);
      else leadVel = 0;
      lastLead = lead;
      if (horse.gettingUp) {
        // Carry the body along a smooth path to its spot; the legs dangle and follow through their joints.
        rise.t += dt;
        const k = Math.min(1, rise.t / rise.time);
        const e = k * k * (3 - 2 * k);
        const lift = Math.sin(Math.PI * Math.min(1, k * 1.25)) * 0.5;
        torso.setNextKinematicTranslation({
          x: rise.p0.x + ((lead ?? rise.p0.x) - rise.p0.x) * e,
          y: rise.p0.y + (standY() + 0.04 - rise.p0.y) * e + lift,
          z: rise.p0.z + (rise.z - rise.p0.z) * e,
        });
        torso.setNextKinematicRotation(slerp(rise.q0, { x: 0, y: 0, z: 0, w: 1 }, e));
        if (k >= 1) {
          torso.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
          horse.gettingUp = false; horse.fallen = false;
          downFor = 0; stuckFor = 0; rise = null; gait = 0;
          for (const b of bodies) { b.setLinvel(ZERO, true); b.setAngvel(ZERO, true); }
        }
      } else if (horse.fallen) {
        if (limpFor > 0) { limpFor -= dt; if (limpFor <= 0) limp(false); }
      } else {
        downFor = down ? downFor + dt : 0;
        // sitting like a dog, or propped on another horse: not down, but not standing either
        const v = torso.linvel(), w = torso.angvel();
        const still = Math.hypot(v.x, v.y, v.z) < 0.3 && Math.hypot(w.x, w.y, w.z) < 0.5;
        const slumped = horse.upDot < H.stuckUpDot || ty_ < H.stuckHeight;
        stuckFor = slumped && still ? stuckFor + dt : 0;
        // fell over without a typo (bumped, wedged): it gets itself back up
        if (downFor >= H.fallenDelay || stuckFor >= H.stuckDelay) startRise(H.getUpTime * 1000);
        else if (!down && lead !== null) lead_(dt);
      }

      let kicking = false;
      for (const n of LEGS) {
        const L = legs[n];
        if (limpFor > 0) continue;
        if (L.phase === 'raise') {
          L.t += dt;
          const k = Math.min(1, L.t / H.liftTime);
          aim(L, H.liftX * k, H.standReach - H.liftRise * k);
          if (k >= 1) L.phase = 'idle';
        } else if (L.phase === 'push') {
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
      // balance: a standing leg crouches when the opposite corner's leg is in the air,
      // and legs stretch or crouch slightly to level the body.
      const busy = LEGS.some(n => legs[n].state === 'lifted' || legs[n].phase !== 'idle');
      if (busy) settle = 0.6; else settle = Math.max(0, settle - dt);
      if (!horse.fallen && !horse.gettingUp && !down && settle > 0) {
        const r = torso.rotation();
        let shift = 0;
        for (const n of LEGS) if (legs[n].state === 'lifted') shift += n[0] === 'F' ? H.weightShift : -H.weightShift;
        for (const n of LEGS) {
          const L = legs[n];
          if (L.state !== 'down' || L.phase !== 'idle') continue;
          const [ox, oz] = LEG_OFFSET[n];
          const dy = qrot(r, { x: ox, y: 0, z: oz }).y;
          const level = settle < 0.3 ? 0 : Math.max(-H.levelMax, Math.min(H.levelMax, H.levelGain * dy));
          const ff = legs[DIAGONAL[n]].state === 'lifted' ? H.diagonalShift : 0;
          const reach = Math.round((H.standReach - ff - level) * 200) / 200; // 5 mm steps so a resting horse can sleep
          if (reach !== L.reach || shift !== L.shift) { aim(L, shift, reach); L.reach = reach; L.shift = shift; }
        }
      }
      glide = kicking ? H.glideTail : Math.max(0, glide - dt);
      const led = lead !== null && !horse.fallen && !horse.gettingUp
        && (lead - torso.translation().x > 0.05 || Math.abs(torso.linvel().x) > 0.3);
      for (const n of LEGS) {
        const L = legs[n];
        const f = led ? H.glideFriction : L.phase === 'push' ? H.kickFriction
          : (glide > 0 || led || L.phase === 'recover') ? H.glideFriction : H.idleFriction;
        if (f !== L.friction) { L.friction = f; L.hoof.setFriction(f); }
      }
    },
    destroy() { for (const b of bodies) world.removeRigidBody(b); },
  };
  return horse;
}
