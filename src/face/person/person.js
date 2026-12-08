// Turns one camera capture into a person: the offsets and colours the dots take.
//
// createPerson({ landmarks, image, mirror, scores }, config)
//   landmarks: MediaPipe list of { x, y, z }. image: { width, height, data } as an ImageData.
//   scores:    optional blendshape scores { jawOpen, mouthSmileLeft, mouthSmileRight,
//              eyeBlinkLeft, eyeBlinkRight }; a missing one counts as 0.
//              Without them only the head turn is judged.
//   Returns { ok: false, reason } with one of these, checked in this order:
//     'no face found', 'look straight at the camera', 'close your mouth', 'relax your face',
//     'open your eyes'
//   or { ok: true, person } with person = { anchors, offset(out, u, v), colorAt(out, u, v, feature) }.
//   offset: head units; x and y times config.person.shape, z times config.person.depth.
//           Only how the person differs from the average human face (canonical.js)
//           counts, so the average face gives no offset. Each anchor's shift and
//           the interpolated one are cut to config.person.limit.
//   colorAt: the baked colour map, see bake.js. It is read where the person's
//           features really are: the full difference to the built-in face, cut
//           at 3 * limit.
//   saved:  { uncut, color } plain data (no picture: the anchor shifts and the
//           baked colour map) that restorePerson(saved, config) turns into the
//           same person again, e.g. on the next visit.

import { ANCHORS } from './anchors.js';
import { fitAnchors } from './fit.js';
import { createInterp } from './interp.js';
import { bakeColors, colorsFrom } from './bake.js';
import { CANONICAL } from './canonical.js';

// How the average human face differs from the built-in one, per anchor.
const canonical = [];
for (const [i, [x, y, z]] of Object.entries(CANONICAL)) canonical[i] = { x, y: -y, z: -z }; // MediaPipe axes
const BASELINE = fitAnchors(canonical, { width: 1, height: 1 }).uncut;

// Cuts the vector of length 3 at out to length max.
function cut(out, max) {
  const len = Math.hypot(out[0], out[1], out[2]);
  if (len > max) { const k = max / len; out[0] *= k; out[1] *= k; out[2] *= k; }
  return out;
}

export function createPerson({ landmarks, image, mirror = false, scores = null }, config) {
  const p = config.person;
  const width = image?.width, height = image?.height;
  const fit = width > 0 && height > 0 && image.data
    ? fitAnchors(landmarks, { width, height, mirror }) : null;
  if (!fit) return { ok: false, reason: 'no face found' };

  const { yaw, pitch, roll } = fit.turn;
  if (Math.max(Math.abs(yaw), Math.abs(pitch), Math.abs(roll)) > p.maxTurn) {
    return { ok: false, reason: 'look straight at the camera' };
  }
  if (scores) {
    const s = (name) => scores[name] ?? 0;
    if (s('jawOpen') > p.maxJawOpen) return { ok: false, reason: 'close your mouth' };
    if ((s('mouthSmileLeft') + s('mouthSmileRight')) / 2 > p.maxSmile) return { ok: false, reason: 'relax your face' };
    if ((s('eyeBlinkLeft') + s('eyeBlinkRight')) / 2 > p.maxBlink) return { ok: false, reason: 'open your eyes' };
  }

  const made = build(fit.uncut, config, (residual) => bakeColors(image, {
    toPicture: fit.toPicture, residual, size: p.mapSize, base: config.render.color,
    maxGain: p.maxGain, skinQuantile: p.skinQuantile,
  }));
  return { ok: true, person: made };
}

// A person again from its saved data; null when the data does not fit.
export function restorePerson(saved, config) {
  const c = saved?.color;
  if (!saved || saved.uncut?.length !== ANCHORS.length * 3 || !c || !(c.size > 0)
    || c.map?.length !== c.size * c.size * 3 || !Number.isFinite(c.gain)) return null;
  return build(Float32Array.from(saved.uncut), config,
    () => colorsFrom({ size: c.size, gain: c.gain, map: Float32Array.from(c.map) }, config.render.color));
}

// The person from the anchor shifts (uncut) and a maker of its colorAt.
function build(uncut, config, colors) {
  const p = config.person;
  const points = new Float32Array(ANCHORS.flatMap((a) => [a.u, a.v]));
  const own = uncut.map((d, i) => d - BASELINE[i]);
  for (let i = 0; i < own.length; i += 3) cut(own.subarray(i, i + 3), p.limit);
  const shapeAt = createInterp(points, own, 3, { reach: p.reach });
  const fullAt = createInterp(points, uncut, 3, { reach: p.reach });
  // Cut like each anchor, so no place moves farther than the limit.
  const diffAt = (out, u, v) => cut(shapeAt(out, u, v), p.limit);
  const residual = (out, u, v) => cut(fullAt(out, u, v), 3 * p.limit);
  const offset = (out, u, v) => {
    diffAt(out, u, v);
    out[0] *= p.shape; out[1] *= p.shape; out[2] *= p.depth;
    return out;
  };
  const colorAt = colors(residual);
  const saved = { uncut: Array.from(uncut), color: colorAt.saved };
  return { anchors: ANCHORS, offset, colorAt, saved };
}
