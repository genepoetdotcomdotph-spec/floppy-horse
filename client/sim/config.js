// Every tuning number for the simulation lives here.
export const LEGS = ['FL', 'FR', 'BL', 'BR'];
export const ACTIONS = ['lift', 'stomp'];
export const DT = 1 / 60;

// A horse moving faster than this (m/s) has been flung by a physics hiccup.
export const MAX_SANE_SPEED = 20;

export const TRACK = { length: 100, laneWidth: 4, startX: -10, endX: 115, railOffset: 1.5 };

export const HORSE = {
  // shape (metres)
  torsoHalf: [0.8, 0.26, 0.34],
  hipX: 0.62,          // hips this far in front of / behind the torso centre
  hipZ: 0.45,          // half the stance width
  upperLen: 0.5,
  lowerLen: 0.5,
  legHalfWidth: 0.07,
  hoofRadius: 0.08,
  // weight (kg)
  torsoMass: 160,
  ballastMass: 80,    // extra weight slung low under the belly
  ballastY: -0.35,
  upperMass: 40,
  lowerMass: 30,
  // joints
  hipStiffness: 25000, hipDamping: 2500,
  kneeStiffness: 25000, kneeDamping: 2000,
  // body wobble damping
  linearDamping: 0.05,
  angularDamping: 1.2,
  // hooves
  idleFriction: 1.0,
  glideFriction: 0.12,   // other hooves while one leg is kicking
  ballastX: -0.12,
  // leg moves. Each pose is where the hoof goes relative to the hip:
  // x = metres forward of the hip, reach = metres below the hip.
  standReach: 0.96,     // slightly crouched, so a stomp can press down further
  liftX: 0.30, liftRise: 0.30, liftTime: 0.12,
  plantX: 0.45,         // a stomp plants the hoof this far forward...
  pushX: -0.40,         // ...and drags it this far back
  press: 0.05,          // how much deeper than standing the kick presses
  pushTime: 0.22,
  recoverTime: 0.18,    // leg sliding back under the body after the kick
  glideTail: 0.20,      // other hooves keep gliding this long after a kick ends
  kickFriction: 3.0,
  // balance: standing legs change length a little to keep the body level
  diagonalShift: 0.07,  // the leg opposite a lifted leg crouches this much
  weightShift: 0.12,   // standing hooves step this far toward a lifted front leg (or away from a lifted back leg), moving the body's weight off it
  levelGain: 0.5,       // extra crouch/stretch per metre of corner height error
  levelMax: 0.10,
  // fall + get-up
  fallenDelay: 1.0,
  stuckDelay: 2.5,       // a horse lying still in a not-quite-standing pose this long counts as fallen
  stuckUpDot: 0.9, stuckHeight: 0.9,
  downUpDot: 0.6,        // leaning further than this counts as down...
  downHeight: 0.75,      // ...and so does the body being this close to the ground
  getUpTime: 1.2,        // seconds the righting move takes (Version 2: fixed typo penalty)
  // Version 2: the horse is "led along" toward its official typed distance
  leadGain: 3,           // extra m/s wanted per metre behind the lead
  leadBrake: 6,          // m/s^2: slows this gently to stop on the lead
  leadResponse: 6,       // how quickly (1/s) the horse's speed follows the wanted speed
  leadMaxForce: 6000,
  leadVelTime: 0.25,     // seconds over which the lead's speed is averaged
  laneStiffness: 3000, laneDamping: 1500,   // pull back to the lane centre
  yawStiffness: 1500, yawDamping: 600,      // keep facing down the track
  flopLimp: 0.4,         // seconds the legs go limp on a typo
  flopImpulse: 900,      // forward-down trip at the head (N s)
};

// height of the torso centre when standing with straight legs
// hip-to-hoof-centre link lengths used by the leg solver
export const LINK1 = HORSE.upperLen;
export const LINK2 = HORSE.lowerLen + 0.02;
// height of the torso centre when standing
export const HIP_DROP = HORSE.torsoHalf[1] - 0.06;
export const standY = () => HORSE.hoofRadius + HORSE.standReach + HIP_DROP;
