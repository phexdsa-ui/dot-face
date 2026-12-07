// Measuring points on the face map, each tied to the same place on the
// MediaPipe Face Mesh (478 points with iris). Data only.
//
// ANCHORS: array of { name, u, v, landmark, partner }. u, v come from LAYOUT, u signed:
// u < 0 is the viewer's left, u > 0 the viewer's right; midline points (u = 0)
// are listed once. Names end in L or R for that side. partner is the index of
// the same point on the other side (a midline point is its own partner).
// Convention: the camera picture is not mirrored. The subject's right eye
// (mesh 33, 133) is on the picture's left, which is the viewer's left (u < 0).
//
// Use: import { ANCHORS } from './anchors.js'. The fit reads landmark, the
// colour and shape maps read u and v.

import { LAYOUT as L } from '../regions/layout.js';

const list = [];
// Midline point.
const mid = (name, [u, v], landmark) => list.push({ name, u, v, landmark, partner: list.length });
// Pair: viewer's left (u < 0) with landmark lm[0], viewer's right with lm[1].
const pair = (name, [u, v], lm) => {
  const i = list.length;
  list.push({ name: `${name}L`, u: -u, v, landmark: lm[0], partner: i + 1 });
  list.push({ name: `${name}R`, u, v, landmark: lm[1], partner: i });
};

pair('eyeInner', L.eye.inner, [133, 362]);
pair('eyeOuter', L.eye.outer, [33, 263]);
pair('iris', L.eye.center, [468, 473]);
pair('browInner', L.brow.inner, [107, 336]);
pair('browPeak', L.brow.peak, [105, 334]);
pair('browOuter', L.brow.outer, [70, 300]);
mid('noseTop', L.nose.top, 168);
mid('noseTip', L.nose.tip, 1);
mid('noseBase', L.nose.base, 2);
pair('noseWing', L.nose.wing, [129, 358]);
pair('nostril', L.nose.nostril, [98, 327]);
pair('mouthCorner', L.mouth.corner, [61, 291]);
mid('upperLipDip', L.mouth.upperDip, 0);
pair('upperLipPeak', L.mouth.upperPeak, [37, 267]);
mid('lowerLipEdge', L.mouth.lowerEdge, 17);
mid('chinBottom', L.chin.bottom, 152);
pair('jawMid', L.jaw.mid, [150, 379]);
pair('jawCorner', L.jaw.corner, [58, 288]);
pair('jawEar', L.jaw.ear, [234, 454]);
pair('cheekBone', L.cheek.bone, [116, 345]);
pair('cheekHollow', L.cheek.hollow, [205, 425]);
pair('temple', L.skull.temple, [21, 251]);
mid('hairline', [0, L.skull.hairline], 10);

export const ANCHORS = list;
