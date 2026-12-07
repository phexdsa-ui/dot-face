// The 16 feature curves of the neutral face, built from the layout.
//
// A curve record:
//   id, name   feature id and name (names.js)
//   region     region id
//   side       -1 viewer's left, 0 centre, 1 viewer's right
//   kind       'spline' | 'arch' | 'ring'
//   data       control points: { pts } | { from, control, to } | { center, ru, rv }
//   share      share of all curve dots; the shares add up to 1
//   width      size of the scatter across the curve, in v units
//   profile    'line'  soft, both sides     'band'  even, both sides
//              'above' soft, +s side only   'below' soft, -s side only
//              'disc'  filled towards the centre of a ring
//   taper      optional (t) => factor on the width along the curve
//   closed     true for rings
//   point      (out, t) => out, neutral position on the face map
//   arc        arc-length table (shapes.js)
//
// Sided curves run from the midline outwards (t = 0 near the nose).
// Centre curves run from the viewer's left to the viewer's right.

import { FEATURES, FEATURE_ID, REGION_ID, SIDE, SKIN } from './names.js';
import { LAYOUT } from './layout.js';
import {
  lerp, spline, quadBezier, ellipsePoint, tangentOf, normalOf, arcTable, mirrorPoints,
} from './shapes.js';

const TAU = Math.PI * 2;

// [midline point, ..., outer point] -> full curve from left to right.
function symmetric(rightHalf) {
  return [
    ...mirrorPoints(rightHalf, -1).reverse(),
    ...rightHalf.slice(1).map((p) => [p[0], p[1]]),
  ];
}

// Control point that makes an arch pass through `peak` at its middle.
function archControl(from, to, peak) {
  return [
    2 * peak[0] - 0.5 * (from[0] + to[0]),
    2 * peak[1] - 0.5 * (from[1] + to[1]),
  ];
}

// Call again with a changed layout to rebuild everything while tuning.
export function buildCurves(L = LAYOUT) {
  const ax = L.aspect;
  const list = [];
  const byId = new Array(FEATURES.length).fill(null);

  function add(name, region, side, kind, data, options) {
    const id = FEATURE_ID[name];
    if (id === undefined) throw new Error(`[dotface] unknown feature "${name}"`);

    let point;
    if (kind === 'spline') {
      point = (out, t) => spline(out, data.pts, t);
    } else if (kind === 'arch') {
      point = (out, t) => quadBezier(out, data.from, data.control, data.to, t);
    } else {
      point = (out, t) => ellipsePoint(out, data.center[0], data.center[1], data.ru, data.rv, t * TAU);
    }

    const curve = {
      id, name, side, kind, data, ax, point,
      region: REGION_ID[region],
      share: options.share,
      width: options.width,
      profile: options.profile,
      taper: options.taper ?? null,
      closed: kind === 'ring',
      arc: arcTable(point, 64, ax),
    };
    list.push(curve);
    byId[id] = curve;
  }

  // ---------- one of each per side ----------
  for (const [suffix, side] of [['L', SIDE.L], ['R', SIDE.R]]) {
    const m = (pts) => mirrorPoints(pts, side);
    const one = (p) => m([p])[0];

    // Brow: a band that thins towards the temple.
    add(`brow${suffix}`, 'brow', side, 'spline',
      { pts: m([L.brow.inner, L.brow.peak, L.brow.outer]) },
      { share: 0.07, width: L.brow.thickness / 2, profile: 'band', taper: (t) => 1 - 0.6 * t });

    // Lids: two arches between the corners of the eye.
    const e = L.eye;
    const from = one(e.inner);
    const to = one(e.outer);
    const top = one([e.center[0], e.center[1] + e.upper]);
    const bottom = one([e.center[0], e.center[1] - e.lower]);
    add(`upperLid${suffix}`, 'eye', side, 'arch',
      { from, to, control: archControl(from, to, top) },
      { share: 0.055, width: 0.005, profile: 'line' });
    add(`lowerLid${suffix}`, 'eye', side, 'arch',
      { from, to, control: archControl(from, to, bottom) },
      { share: 0.035, width: 0.004, profile: 'line' });

    // Iris: a ring, filled towards the pupil. The sign of ru mirrors it.
    add(`iris${suffix}`, 'eye', side, 'ring',
      { center: one(e.center), ru: e.iris.ru * side, rv: e.iris.rv },
      { share: 0.05, width: e.iris.rv, profile: 'disc' });

    // Nostril wing: a C shape, open towards the midline.
    const n = L.nose;
    add(`nostril${suffix}`, 'nose', side, 'spline',
      { pts: m([
        [n.wing[0] * 0.55, n.wing[1] + 0.05],
        n.wing,
        [n.nostril[0] + n.nostrilSize.ru * 0.7, n.nostril[1] - n.nostrilSize.rv],
        [n.nostril[0] - n.nostrilSize.ru * 0.9, n.base[1]],
      ]) },
      { share: 0.04, width: 0.007, profile: 'line' });
  }

  // ---------- centre curves ----------
  const n = L.nose;
  add('noseRidge', 'nose', SIDE.C, 'spline',
    { pts: [n.top, [0, (n.top[1] + n.tip[1]) / 2], n.tip, n.base].map((p) => [p[0], p[1]]) },
    { share: 0.07, width: 0.014, profile: 'line' });

  const mo = L.mouth;
  const shoulder = [
    lerp(mo.upperPeak[0], mo.corner[0], 0.55),
    lerp(mo.upperPeak[1], mo.corner[1], 0.55) + 0.008,
  ];
  add('upperLipEdge', 'mouth', SIDE.C, 'spline',
    { pts: symmetric([mo.upperDip, mo.upperPeak, shoulder, mo.corner]) },
    { share: 0.08, width: 0.006, profile: 'line' });

  // Both seams lie on the same line while the mouth is closed. The upper
  // one scatters its dots up into the upper lip, the lower one down.
  const seam = [mo.center, [mo.corner[0] * 0.5, mo.center[1] + 0.004], mo.corner];
  add('upperLipSeam', 'mouth', SIDE.C, 'spline',
    { pts: symmetric(seam) },
    { share: 0.07, width: 0.014, profile: 'above' });
  add('lowerLipSeam', 'mouth', SIDE.C, 'spline',
    { pts: symmetric(seam) },
    { share: 0.07, width: 0.014, profile: 'below' });

  add('lowerLipEdge', 'mouth', SIDE.C, 'spline',
    { pts: symmetric([
      mo.lowerEdge,
      [mo.corner[0] * 0.55, lerp(mo.corner[1], mo.lowerEdge[1], 0.8)],
      mo.corner,
    ]) },
    { share: 0.08, width: 0.006, profile: 'line' });

  // Jawline: ear to ear through the chin, dots scattered up onto the jaw.
  add('jawline', 'jaw', SIDE.C, 'spline',
    { pts: symmetric([
      L.chin.bottom,
      [L.chin.halfWidth, L.chin.bottom[1] + 0.015],
      L.jaw.mid,
      L.jaw.corner,
      L.jaw.ear,
    ]) },
    { share: 0.13, width: 0.03, profile: 'above' });

  // ---------- checks ----------
  const total = list.reduce((sum, c) => sum + c.share, 0);
  if (Math.abs(total - 1) > 1e-6) {
    throw new Error(`[dotface] curve shares add up to ${total}, not 1`);
  }
  for (let id = 0; id < FEATURES.length; id++) {
    if (id !== SKIN && !byId[id]) throw new Error(`[dotface] feature "${FEATURES[id]}" has no curve`);
  }

  return { list, byId };
}

const _n = [0, 0];

// Position on the map for a dot at t along the curve and s across it.
// Positive s means the same thing on both halves of the face: up for curves
// that run sideways, towards the centre for the iris.
export function curveAt(out, curve, t, s = 0) {
  curve.point(out, t);
  if (s !== 0) {
    tangentOf(_n, curve.point, t);
    normalOf(_n, _n, curve.ax);
    const k = curve.side < 0 ? -s : s;
    out[0] += _n[0] * k;
    out[1] += _n[1] * k;
  }
  return out;
}

const built = buildCurves();
export const CURVES = built.list;        // the 16 curves
export const CURVE_BY_ID = built.byId;   // indexed by feature id; [SKIN] is null