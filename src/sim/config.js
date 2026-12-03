// Every tuning number for the simulation lives here.
export const LEGS = ['FL', 'FR', 'BL', 'BR'];
export const ACTIONS = ['lift', 'stomp'];
export const DT = 1 / 60;

export const TRACK = { length: 100, laneWidth: 4, startX: -10, endX: 115, railOffset: 1.5 };

export const HORSE = {
  // shape (metres)
  torsoHalf: [0.8, 0.26, 0.28],
  hipX: 0.62,          // hips this far in front of / behind the torso centre
  hipZ: 0.36,          // half the stance width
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
  glideFriction: 0.25,   // other hooves while one leg is kicking
  ballastX: -0.12,
  // fall + get-up
  fallenDelay: 1.0,
};

// height of the torso centre when standing with straight legs
export const STAND_Y = HORSE.hoofRadius * 2 + HORSE.lowerLen + HORSE.upperLen + HORSE.torsoHalf[1] - 0.06;
