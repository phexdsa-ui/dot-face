// Turns the face parameters into what the per-dot loop needs:
// one weight per slot, the jaw angle and the head rotation.
// Also resolves parameters that conflict with each other.

import { SLOTS, SLOT_ID as S, SLOT_COUNT } from './slots.js';

export const POSE = {
  jawMaxAngle: 0.38, // radians at jawOpen = 1, about 22 degrees
  // Point the head turns about: v is its height on the map scale, depth its
  // distance in front of the ear line. Both in head units.
  neck: { v: -0.3, depth: 0 },

  // Rules for conflicting parameters.
  pressRelease: 0.4,     // jawOpen at which pressed lips have fully let go
  smileWidens: 0.5,      // share of mouthWide that a full smile takes away
  raiseCoversInner: 0.6, // share of browInnerUp that a full browRaise takes away
};

export function createPose() {
  const state = {
    weights: new Float32Array(SLOT_COUNT),
    active: [],                                              // slots with a non-zero weight
    jawAngle: 0,
    rotation: new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]), // 3 x 3, row by row
    turned: false,
  };

  function update(params) {
    const w = state.weights;

    // A slot takes the value of the parameter with the same name.
    for (let k = 0; k < SLOT_COUNT; k++) w[k] = params[SLOTS[k]] ?? 0;
    const smile = params.smile ?? 0;
    w[S.smileUp] = smile > 0 ? smile : 0;
    w[S.smileDown] = smile < 0 ? -smile : 0;
    const jawOpen = params.jawOpen ?? 0;

    // ---------- rules ----------

    // A closed eye ignores widen, squint and gaze.
    const eyeOpen = Math.max(0, 1 - w[S.eyeClose]);
    w[S.eyeWide] *= eyeOpen;
    w[S.eyeSquint] *= eyeOpen;
    w[S.gazeX] *= eyeOpen;
    w[S.gazeY] *= eyeOpen;

    // Wide and round cancel; a smile already stretches the mouth.
    const wide = w[S.mouthWide];
    const round = w[S.mouthRound];
    w[S.mouthWide] = Math.max(0, wide - round) * (1 - POSE.smileWidens * w[S.smileUp]);
    w[S.mouthRound] = Math.max(0, round - wide);

    // Pressed lips let go as the jaw opens.
    w[S.lipPress] *= Math.max(0, 1 - jawOpen / POSE.pressRelease);

    // A raised brow has already lifted its inner end.
    w[S.browInnerUp] *= 1 - POSE.raiseCoversInner * w[S.browRaise];

    // ---------- results ----------

    state.active.length = 0;
    for (let k = 0; k < SLOT_COUNT; k++) {
      if (Math.abs(w[k]) > 1e-4) state.active.push(k);
    }

    state.jawAngle = jawOpen * POSE.jawMaxAngle;

    // Head: turn (about Y), then nod (about X), then tilt (about Z).
    const yaw = params.headYaw ?? 0;
    const pitch = params.headPitch ?? 0;
    const roll = params.headRoll ?? 0;
    state.turned = yaw !== 0 || pitch !== 0 || roll !== 0;
    if (state.turned) {
      const cy = Math.cos(yaw), sy = Math.sin(yaw);
      const cp = Math.cos(pitch), sp = Math.sin(pitch);
      const cr = Math.cos(roll), sr = Math.sin(roll);
      const R = state.rotation;
      R[0] = cy * cr + sy * sp * sr;
      R[1] = -cy * sr + sy * sp * cr;
      R[2] = sy * cp;
      R[3] = cp * sr;
      R[4] = cp * cr;
      R[5] = -sp;
      R[6] = -sy * cr + cy * sp * sr;
      R[7] = sy * sr + cy * sp * cr;
      R[8] = cy * cp;
    }
    return state;
  }

  return { state, update };
}