// Turns one camera capture into a person: the offsets and colours the dots take.
//
// createPerson({ landmarks, image, mirror, scores }, config)
//   landmarks: MediaPipe list of { x, y, z }. image: { width, height, data } as an ImageData.
//   scores:    optional blendshape scores { jawOpen, mouthSmileLeft, mouthSmileRight }.
//              Without them only the head turn is judged.
//   Returns { ok: false, reason } with one of these, checked in this order:
//     'no face found', 'look straight at the camera', 'close your mouth', 'relax your face'
//   or { ok: true, person } with person = { anchors, offset(out, u, v), colorAt(out, u, v, feature) }.
//   offset: head units; x and y times config.person.shape, z times config.person.depth.
//           The interpolated shift is cut to config.person.limit, as each anchor's is.
//   colorAt: the baked colour map, see bake.js.

import { ANCHORS } from './anchors.js';
import { fitAnchors } from './fit.js';
import { createInterp } from './interp.js';
import { bakeColors } from './bake.js';

export function createPerson({ landmarks, image, mirror = false, scores = null }, config) {
  const p = config.person;
  const width = image?.width, height = image?.height;
  const fit = width > 0 && height > 0
    ? fitAnchors(landmarks, { width, height, mirror, limit: p.limit }) : null;
  if (!fit) return { ok: false, reason: 'no face found' };

  const { yaw, pitch, roll } = fit.turn;
  if (Math.max(Math.abs(yaw), Math.abs(pitch), Math.abs(roll)) > p.maxTurn) {
    return { ok: false, reason: 'look straight at the camera' };
  }
  if (scores) {
    if (scores.jawOpen > p.maxJawOpen) return { ok: false, reason: 'close your mouth' };
    if ((scores.mouthSmileLeft + scores.mouthSmileRight) / 2 > p.maxSmile) {
      return { ok: false, reason: 'relax your face' };
    }
  }

  const points = new Float32Array(ANCHORS.flatMap((a) => [a.u, a.v]));
  const at = createInterp(points, fit.diff, 3, { reach: p.reach });
  // A Gaussian blend can overshoot between close anchors: cut it like each anchor.
  const diffAt = (out, u, v) => {
    at(out, u, v);
    const len = Math.hypot(out[0], out[1], out[2]);
    if (len > p.limit) { const k = p.limit / len; out[0] *= k; out[1] *= k; out[2] *= k; }
    return out;
  };
  const offset = (out, u, v) => {
    diffAt(out, u, v);
    out[0] *= p.shape; out[1] *= p.shape; out[2] *= p.depth;
    return out;
  };
  const colorAt = bakeColors(image, {
    toPicture: fit.toPicture, residual: diffAt, size: p.mapSize, base: config.render.color,
  });
  return { ok: true, person: { anchors: ANCHORS, offset, colorAt } };
}
