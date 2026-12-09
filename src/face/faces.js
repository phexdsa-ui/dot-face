// Built-in faces: shapes the dots can take without a camera picture. Data and
// one small maker.
//
// FACES: { id: { label, emoji, shift, bands } }. shift names anchors (person/anchors.js)
// without their L or R ending and gives how that point moves from the
// neutral face, [x, y, z] in head units (+x away from the midline, +y up,
// +z towards the viewer), for the viewer's right side; the left side is its
// mirror. A name with its L or R (jawMidR) adds a shift for that side only,
// same directions. Anchors not named stay where they are. bands (optional) reshape a
// whole stretch of the face, which a few anchors cannot do smoothly: from v
// = from (no change) to v = to (full change) the face is narrowed by the
// share narrow (negative widens), lifted by lift and moved back by back (head
// units), with a smooth step in between, and stays so beyond to. 'neutral'
// is the face as it was first drawn: no shift.
//
// faceOffset(id, { reach }) -> offset(out, u, v) for rig.setOffset (via
// dots.setFace), or null for a face without shift or an unknown id. Between
// the anchors the shift is blended like a person's (person/interp.js), so a
// built-in face and a captured one move the dots the same way.
//
// Male and female follow the usual measured differences between adult
// faces, the female one with a narrower, shorter lower face and a smaller chin,
// a flatter brow ridge with higher, more arched brows, slightly wider set
// eyes, a smaller, slightly upturned nose, fuller lips, fuller and higher
// cheeks, a rounder forehead with a lower hairline; male the other way.
// Elder: longer nose, thinner lips, hollow cheeks, sagging jaw. Tuned by eye on
// tests/test-faces.html.

import { ANCHORS } from './person/anchors.js';
import { LAYOUT } from './regions/layout.js';
import { createInterp } from './person/interp.js';
import { headPoint, HEAD_FORM } from './rig/head.js';

export const FACES = {
  neutral: { label: 'Neutral', emoji: '🙂', shift: {} },
  male: {
    label: 'Male',
    emoji: '👨',
    shift: {
      // brows: lower, over a heavier ridge
      browInner:    [0, -0.018, 0.03],
      browPeak:     [0, -0.028, 0.03],
      browOuter:    [0, -0.015, 0.02],
      // nose: bigger, wider
      noseTop:      [0, 0, 0.01],
      noseTip:      [0, -0.012, 0.022],
      noseBase:     [0, -0.008, 0.008],
      noseWing:     [0.012, -0.005, 0.005],
      nostril:      [0.006, -0.006, 0.004],
      // lips: thinner, the mouth a touch wider
      mouthCorner:  [0.01, 0, 0],
      upperLipDip:  [0, 0, -0.008],
      upperLipPeak: [0, -0.004, -0.008],
      lowerLipEdge: [0, 0.006, -0.006],
      // cheeks: flatter, more hollow under the bone
      cheekBone:    [0.005, -0.005, 0],
      cheekHollow:  [0.005, 0, -0.012],
      // forehead: higher hairline
      hairline:     [0, 0.025, 0],
    },
    // lower face: wider, squarer jaw and a longer, forward chin
    bands: [
      { from: -0.25, to: -0.7, narrow: -0.11, lift: -0.02, back: -0.01 },
      { from: -0.75, to: -1, narrow: 0.04, lift: -0.01, back: -0.01 }, // keeps the chin itself square, not wide
    ],
  },
  female: {
    label: 'Female',
    emoji: '👩',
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
    bands: [{ from: -0.2, to: -0.95, narrow: 0.12, lift: 0.045, back: 0.012 }],
  },
  elder: {
    label: 'Elder',
    emoji: '👴',
    shift: {
      // brows and eyes: the outer ends droop
      browPeak:     [0, -0.01, 0],
      browOuter:    [0, -0.025, -0.005],
      eyeOuter:     [0, -0.01, 0],
      // nose: longer, the tip lower
      noseTip:      [0, -0.022, 0.015],
      noseBase:     [0, -0.018, 0],
      noseWing:     [0.008, -0.015, 0],
      nostril:      [0.004, -0.016, 0],
      // lips: thinner, the corners down
      mouthCorner:  [0, -0.022, -0.005],
      upperLipDip:  [0, -0.01, -0.012],
      upperLipPeak: [0, -0.012, -0.012],
      lowerLipEdge: [0, 0, -0.01],
      // cheeks and temples: hollow
      cheekBone:    [0, -0.008, -0.005],
      cheekHollow:  [-0.025, -0.015, -0.03],
      temple:       [-0.02, 0, -0.01],
      // jowls: the jawline sags
      jawMid:       [0.015, -0.045, 0],
      jawCorner:    [0.005, -0.03, 0],
      chinBottom:   [0, -0.012, 0],
      // receding hairline
      hairline:     [0, 0.05, -0.005],
    },
  },
};

export const FACE_IDS = Object.keys(FACES);

// More points for shapes moulded by hand (Dot sculpt), where the anchors are
// few: the cheeks. Same form as ANCHORS (u, v on the face map, viewer's left
// first), but no camera landmark, so a captured person's fit is untouched.
const extraPairs = [
  ['underEye', [0.24, -0.08]],   // the top of the cheek, under the eye
  ['cheekApple', [0.33, -0.24]], // the round of the cheek
  ['cheekOuter', [0.72, -0.3]],  // the side of the face, below the bone
  ['nasolabial', [0.21, -0.43]], // the fold beside the nose wing
  ['cheekLow', [0.52, -0.7]],    // the lower cheek, above the jaw
];
export const EXTRA_POINTS = extraPairs.flatMap(([name, [u, v]]) => [
  { name: `${name}L`, u: -u, v }, { name: `${name}R`, u, v },
]);
// And a net over the whole face between them (g1L, g1R, ... and g7 on the
// midline), so any spot can be moulded: rows across the face map, kept off
// the named points.
const named = [...ANCHORS, ...EXTRA_POINTS];
const near = (u, v, list, d) => list.some((a) => Math.hypot((a.u - u) * LAYOUT.aspect, a.v - v) < d);
export const GRID_POINTS = [];
for (let v = 0.58, n = 0; v > -1; v -= 0.11) {
  for (let u = 0; u < 1; u += 0.12) {
    const inside = (u / 0.95) ** 2 + ((v + 0.15) / 0.82) ** 2 < 1;
    if (!inside || near(u, v, [...named, ...GRID_POINTS], 0.075)) continue;
    n++;
    if (u === 0) GRID_POINTS.push({ name: `g${n}`, u: 0, v });
    else GRID_POINTS.push({ name: `g${n}L`, u: -u, v }, { name: `g${n}R`, u, v });
  }
}
export const SHAPE_POINTS = [...ANCHORS, ...EXTRA_POINTS, ...GRID_POINTS];

// My face: one shape moulded in Dot sculpt (🗿 Shape, then ⭐), kept in
// localStorage like the face choice, listed as ⭐ Mine after the built-in ones.
const MINE_KEY = 'dotface:face:mine';
export function defineMine(face) {
  if (!face?.shift) {
    delete FACES.mine;
    if (FACE_IDS.includes('mine')) FACE_IDS.splice(FACE_IDS.indexOf('mine'), 1);
    try { globalThis.localStorage?.removeItem(MINE_KEY); } catch { /* not kept */ }
    return;
  }
  FACES.mine = { label: 'Mine', emoji: '⭐', shift: face.shift, ...(face.bands?.length ? { bands: face.bands } : {}) };
  if (!FACE_IDS.includes('mine')) FACE_IDS.push('mine');
  try { globalThis.localStorage?.setItem(MINE_KEY, JSON.stringify(FACES.mine)); } catch { /* not kept */ }
}
try {
  const kept = JSON.parse(globalThis.localStorage?.getItem(MINE_KEY) ?? 'null');
  if (kept?.shift) { FACES.mine = kept; FACE_IDS.push('mine'); }
} catch { /* nothing kept */ }

export function faceOffset(id, { reach }) {
  const face = FACES[id];
  if (!face) return null;
  return shiftOffset(face.shift, face.bands, { reach });
}

// The same for any shift and bands (Dot sculpt's Shape mode moulds them).
export function shiftOffset(shift = {}, bands = [], { reach }) {
  if (!Object.keys(shift).length && !bands?.length) return null;
  bands ??= [];
  // The extra shape points only where the shift moves one of them, with
  // their resting neighbours (they hold the moved one's reach in); elsewhere
  // they would hold the anchors around them back, and cost time.
  const moved = (a) => shift[a.name] || shift[a.name.replace(/[LR]$/, '')];
  const extras = [...EXTRA_POINTS, ...GRID_POINTS];
  const hot = extras.filter(moved);
  const list = [...ANCHORS, ...extras.filter((a) => moved(a)
    || near(a.u, a.v, hot, reach * 0.6))];
  const points = new Float32Array(list.flatMap((a) => [a.u, a.v]));
  const values = new Float32Array(list.length * 3);
  list.forEach((a, i) => {
    // The pair's shift (mirrored), plus this side's own, if any (a face
    // that is not the same on both sides; named with L or R).
    const both = shift[a.name.replace(/[LR]$/, '')];
    const own = a.name !== a.name.replace(/[LR]$/, '') ? shift[a.name] : null;
    if (!both && !own) return;
    const side = a.u < 0 ? -1 : 1;
    for (let c = 0; c < 3; c++) {
      const v = (both?.[c] ?? 0) + (own?.[c] ?? 0);
      values[i * 3 + c] = c === 0 ? v * side : v;
    }
  });
  const anchors = createInterp(points, values, 3, { reach });
  if (!bands.length) return anchors;
  const p = [0, 0, 0];
  return function offset(out, u, v) {
    anchors(out, u, v);
    let placed = false;
    for (const band of bands) {
      let t = (v - band.from) / (band.to - band.from);
      if (t <= 0) continue;
      if (t > 1) t = 1;
      t = t * t * (3 - 2 * t);
      if (!placed) { headPoint(p, u, v); placed = true; }
      out[0] -= (p[0] / HEAD_FORM.scale) * band.narrow * t;
      out[1] += band.lift * t;
      out[2] -= band.back * t;
    }
    return out;
  };
}
