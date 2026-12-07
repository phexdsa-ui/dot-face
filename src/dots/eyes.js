// Eye deformers: eyeClose, eyeWide, eyeSquint, gazeX, gazeY.
// Each is (dot, shift) and describes the slot at full strength (see bind.js).
// All movement here is vertical on the map, except gazeX.

import { LAYOUT, FEATURE_ID as F, FEATURE_COUNT, CURVE_BY_ID, shapes } from '../../regions.js';

const { quadBezier, smoothstep, saturate } = shapes;

// Amounts in map units (v), tune freely. 0.01 is roughly a millimetre.
export const EYES = {
  closeLine: 0.15,     // where the lids meet: 0 = at the lower lid, 1 = at the upper
  wideUpper: 0.022,    // upper lid rises
  wideLower: -0.006,   // lower lid drops a little
  squintLower: 0.02,   // lower lid rises
  squintUpper: -0.012, // upper lid drops a little
  squintBulge: 0.01,   // skin under the eye bunches outwards (head units)
  gazeU: 0.045,        // iris travel sideways at gazeX = 1
  gazeV: 0.022,        // iris travel upwards at gazeY = 1
  gazeLid: 0.4,        // share of the vertical gaze the upper lid follows
  skinAbove: 0.08,     // how far above the upper lid the skin still follows
  skinBelow: 0.06,     // the same below the lower lid
};

const UPPER = 1;
const LOWER = 2;
const IRIS = 3;

// Call again after rebuilding the curves from a changed layout.
export function buildEyes(L = LAYOUT, E = EYES, curvesById = CURVE_BY_ID) {
  // Lid arches of the viewer's right eye; the left eye is reached through |u|.
  const up = curvesById[F.upperLidR].data;
  const low = curvesById[F.lowerLidR].data;
  const u0 = up.from[0];
  const u1 = up.to[0];
  const p = [0, 0];

  // Position along the eye, 0 at the inner corner, 1 at the outer.
  const tOf = (a) => (a - u0) / (u1 - u0);
  const upperV = (t) => quadBezier(p, up.from, up.control, up.to, t)[1];
  const lowerV = (t) => quadBezier(p, low.from, low.control, low.to, t)[1];
  const arch = (t) => 4 * t * (1 - t); // 0 at the corners, 1 in the middle

  const kind = new Uint8Array(FEATURE_COUNT);
  kind[F.upperLidL] = kind[F.upperLidR] = UPPER;
  kind[F.lowerLidL] = kind[F.lowerLidR] = LOWER;
  kind[F.irisL] = kind[F.irisR] = IRIS;

  // Moves the two lid lines and lets the surrounding skin follow.
  // upperMove(t) and lowerMove(t) give each lid's movement in v. The iris
  // is left alone.
  function lids(dot, shift, upperMove, lowerMove) {
    const k = kind[dot.feature];
    if (k === UPPER) { shift.dv = upperMove(dot.a); return; }
    if (k === LOWER) { shift.dv = lowerMove(dot.a); return; }
    if (dot.curve) return; // iris and all other curves

    const t = tOf(Math.abs(dot.u));
    if (t <= 0 || t >= 1) return;
    const above = dot.v - upperV(t);
    if (above >= 0) {
      if (above < E.skinAbove) shift.dv = upperMove(t) * (1 - smoothstep(0, E.skinAbove, above));
      return;
    }
    const below = lowerV(t) - dot.v;
    if (below >= 0 && below < E.skinBelow) {
      shift.dv = lowerMove(t) * (1 - smoothstep(0, E.skinBelow, below));
    }
  }

  // ---------- eyeClose ----------
  const closedV = (t) => {
    const lo = lowerV(t);
    return lo + (upperV(t) - lo) * E.closeLine;
  };
  const closeUpper = (t) => closedV(t) - upperV(t);
  const closeLower = (t) => closedV(t) - lowerV(t);

  function eyeClose(dot, shift) {
    if (kind[dot.feature] === IRIS) {
      // The iris is squashed onto the line where the lids meet.
      shift.dv = closedV(saturate(tOf(Math.abs(dot.u)))) - dot.v;
      return;
    }
    lids(dot, shift, closeUpper, closeLower);
  }

  // ---------- eyeWide ----------
  const wideUpper = (t) => E.wideUpper * arch(t);
  const wideLower = (t) => E.wideLower * arch(t);

  function eyeWide(dot, shift) {
    lids(dot, shift, wideUpper, wideLower);
  }

  // ---------- eyeSquint ----------
  const squintUpper = (t) => E.squintUpper * arch(t);
  const squintLower = (t) => E.squintLower * arch(t);

  function eyeSquint(dot, shift) {
    lids(dot, shift, squintUpper, squintLower);
    // Skin pushed up from below also bunches outwards.
    if (!dot.curve && shift.dv > 0) shift.dh = E.squintBulge * (shift.dv / E.squintLower);
  }

  // ---------- gaze ----------
  // Both irises move the same way; this is the one eye movement that is
  // not mirrored between left and right.
  function gazeX(dot, shift) {
    if (kind[dot.feature] === IRIS) shift.du = E.gazeU;
  }

  function gazeY(dot, shift) {
    const k = kind[dot.feature];
    if (k === IRIS) shift.dv = E.gazeV;
    else if (k === UPPER) shift.dv = E.gazeV * E.gazeLid * arch(dot.a);
    else if (k === LOWER) shift.dv = E.gazeV * E.gazeLid * 0.5 * arch(dot.a);
  }

  return { eyeClose, eyeWide, eyeSquint, gazeX, gazeY };
}