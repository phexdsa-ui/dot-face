// The face rig: turns dots on the face map into 3D positions that follow
// the parameters.
//
//   rig.bind(record, offset, feature, a, b)   once per spawned dot
//   rig.pose(params)                          once per frame
//   rig.placeAll(home, record, count)         once per frame
//   rig.setOffset(fn | null)                  a person's shape; dots bound after it take it
//
// jaw (optional, rig plan portion 4): { weight(dot) -> 0..1, hinge: { v, depth } }

import { buildHead } from './rig/head.js';
import { buildRelief } from './rig/relief.js';
import { buildSurface } from './rig/surface.js';
import { RECORD } from './rig/slots.js';
import { createBinder } from './rig/bind.js';
import { createPose, POSE } from './rig/pose.js';
import { buildJaw } from './rig/jaw.js';
import { buildEyes } from './rig/deformers/eyes.js';
import { buildBrows } from './rig/deformers/brows.js';
import { buildMouth } from './rig/deformers/mouth.js';
import { buildMidface } from './rig/deformers/midface.js';

export function createRig({
  deformers = { ...buildEyes(), ...buildBrows(), ...buildMouth(), ...buildMidface() },
  jaw = buildJaw(),
  head = buildHead(),
  relief = buildRelief(),
} = {}) {
  const surface = buildSurface(head, relief);
  const binder = createBinder({ surface, deformers, jaw });
  const pose = createPose();

  // Pivots in world units.
  const { scale, pivot } = head.form;
  const neckY = POSE.neck.v * scale;
  const neckZ = (POSE.neck.depth - pivot) * scale;
  const hingeY = jaw ? jaw.hinge.v * scale : 0;
  const hingeZ = jaw ? (jaw.hinge.depth - pivot) * scale : 0;

  const { NEUTRAL, JAW, MASK, DELTAS, SIZE } = RECORD;

  // Fills home[0 .. count * 3) with the posed position of every dot.
  function placeAll(home, record, count) {
    const { weights, active, jawAngle, rotation: R, turned } = pose.state;
    const nActive = active.length;

    for (let i = 0, r = 0, o = 0; i < count; i++, r += SIZE, o += 3) {
      let x = record[r + NEUTRAL];
      let y = record[r + NEUTRAL + 1];
      let z = record[r + NEUTRAL + 2];

      // 1. Shape: add the movement of every active slot that touches this dot.
      if (nActive > 0) {
        const mask = record[r + MASK];
        if (mask !== 0) {
          for (let k = 0; k < nActive; k++) {
            const s = active[k];
            if (mask & (1 << s)) {
              const d = r + DELTAS + s * 3;
              const w = weights[s];
              x += w * record[d];
              y += w * record[d + 1];
              z += w * record[d + 2];
            }
          }
        }
      }

      // 2. Jaw: swing about the hinge, by as much as the dot follows the jaw.
      if (jawAngle !== 0) {
        const follow = record[r + JAW];
        if (follow > 0) {
          const angle = jawAngle * follow;
          const c = Math.cos(angle);
          const s = Math.sin(angle);
          const dy = y - hingeY;
          const dz = z - hingeZ;
          y = hingeY + dy * c - dz * s;
          z = hingeZ + dy * s + dz * c;
        }
      }

      // 3. Head: turn everything about the neck.
      if (turned) {
        const dy = y - neckY;
        const dz = z - neckZ;
        const nx = R[0] * x + R[1] * dy + R[2] * dz;
        const ny = R[3] * x + R[4] * dy + R[5] * dz;
        const nz = R[6] * x + R[7] * dy + R[8] * dz;
        x = nx;
        y = neckY + ny;
        z = neckZ + nz;
      }

      home[o] = x;
      home[o + 1] = y;
      home[o + 2] = z;
    }
  }

  return {
    recordSize: SIZE,
    RECORD,
    bind: binder.bind,
    pose: pose.update,
    placeAll,
    state: pose.state,
    surface,
    setOffset: surface.setOffset,
    slotsInUse: binder.slotsInUse,
    hasJaw: jaw !== null,
  };
}