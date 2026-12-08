// Built-in faces: shapes the dots can take without a camera picture. Data and
// one small maker.
//
// FACES: { id: { label, shift, taper } }. shift names anchors (person/anchors.js)
// without their L or R ending and gives how that point moves from the
// neutral face, [x, y, z] in head units (+x away from the midline, +y up,
// +z towards the viewer), for the viewer's right side; the left side is its
// mirror. Anchors not named stay where they are. taper (optional) reshapes
// the lower face as a whole, which a few anchors cannot do smoothly: from v
// = from (no change) down to v = to (full change) the face is narrowed by the
// share narrow, lifted by lift and moved back by back (head units), with a
// smooth step in between, and stays so below. 'male' is the neutral face
// as it was drawn: no shift.
//
// faceOffset(id, { reach }) -> offset(out, u, v) for rig.setOffset (via
// dots.setFace), or null for a face without shift or an unknown id. Between
// the anchors the shift is blended like a person's (person/interp.js), so a
// built-in face and a captured one move the dots the same way.
//
// The female shift follows the usual measured differences between adult
// female and male faces: a narrower, shorter lower face and a smaller chin,
// a flatter brow ridge with higher, more arched brows, slightly wider set
// eyes, a smaller, slightly upturned nose, fuller lips, fuller and higher
// cheeks, a rounder forehead with a lower hairline. Tuned by eye on
// tests/test-faces.html.

import { ANCHORS } from './person/anchors.js';
import { createInterp } from './person/interp.js';
import { headPoint, HEAD_FORM } from './rig/head.js';

export const FACES = {
  male: { label: 'Male', shift: {} },
  female: {
    label: 'Female',
    shift: {
      // cheeks: higher and fuller, less hollow
      cheekBone:    [-0.005, 0.015, 0.02],
      cheekHollow:  [-0.025, 0.01, 0.02],
      temple:       [-0.01, 0, 0],
      // brows: flatter ridge, higher and more arched
      browInner:    [0, 0.012, -0.02],
      browPeak:     [0.005, 0.035, -0.02],
      browOuter:    [0, 0.02, -0.015],
      // eyes: a little wider set and taller-looking
      eyeInner:     [0.004, 0, 0],
      eyeOuter:     [0.01, 0.008, 0],
      // nose: smaller, narrower, tip a little up and in
      noseTop:      [0, 0, -0.01],
      noseTip:      [0, 0.015, -0.035],
      noseBase:     [0, 0.01, -0.01],
      noseWing:     [-0.018, 0.008, -0.008],
      nostril:      [-0.008, 0.01, -0.01],
      // lips: fuller, the mouth a touch narrower
      mouthCorner:  [-0.012, 0.004, 0],
      upperLipDip:  [0, 0.004, 0.015],
      upperLipPeak: [0, 0.01, 0.015],
      lowerLipEdge: [0, -0.012, 0.018],
      // forehead: lower, rounder hairline
      hairline:     [0, -0.04, 0.01],
    },
    // lower face: narrower jaw, softer angle, shorter and smaller chin
    taper: { from: -0.2, to: -0.95, narrow: 0.12, lift: 0.045, back: 0.012 },
  },
};

export const FACE_IDS = Object.keys(FACES);

export function faceOffset(id, { reach }) {
  const face = FACES[id];
  const shift = face?.shift ?? {};
  const taper = face?.taper ?? null;
  if (!face || (!Object.keys(shift).length && !taper)) return null;
  const points = new Float32Array(ANCHORS.flatMap((a) => [a.u, a.v]));
  const values = new Float32Array(ANCHORS.length * 3);
  ANCHORS.forEach((a, i) => {
    const s = shift[a.name.replace(/[LR]$/, '')] ?? shift[a.name];
    if (!s) return;
    const side = a.u < 0 ? -1 : 1;
    values[i * 3] = s[0] * side;
    values[i * 3 + 1] = s[1];
    values[i * 3 + 2] = s[2];
  });
  const anchors = createInterp(points, values, 3, { reach });
  if (!taper) return anchors;
  const p = [0, 0, 0];
  const span = taper.to - taper.from;
  return function offset(out, u, v) {
    anchors(out, u, v);
    let t = (v - taper.from) / span;
    if (t <= 0) return out;
    if (t > 1) t = 1;
    t = t * t * (3 - 2 * t);
    headPoint(p, u, v);
    out[0] -= (p[0] / HEAD_FORM.scale) * taper.narrow * t;
    out[1] += taper.lift * t;
    out[2] -= taper.back * t;
    return out;
  };
}
