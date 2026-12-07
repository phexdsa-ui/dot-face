// Brow deformers: browRaise, browInnerUp, browFurrow.
// Each is (dot, shift) and describes the slot at full strength (see bind.js).

import { FEATURE_ID as F, FEATURE_COUNT, CURVE_BY_ID, shapes } from '../../regions.js';

const { lerp, smoothstep } = shapes;

// Amounts in map units unless noted, tune freely. 0.01 is roughly a millimetre.
export const BROWS = {
  raise: 0.065,       // lift at the peak of the brow
  innerUp: 0.06,      // lift of the inner end
  furrowDown: 0.035,  // drop of the inner end
  furrowIn: 0.03,     // inner ends move this far towards the midline
  furrowBulge: 0.01,  // skin between the brows bunches outwards (head units)
  reachUp: 0.3,       // forehead above the brow that still follows
  reachDown: 0.09,    // skin below the brow that still follows
  reachSide: 0.22,    // skin beyond the outer end that still follows
};

// Call again after rebuilding the curves from a changed layout.
export function buildBrows(B = BROWS, curvesById = CURVE_BY_ID) {
  // Brow line of the viewer's right side; the left is reached through |u|.
  const [inner, peak, outer] = curvesById[F.browR].data.pts;

  const isBrow = new Uint8Array(FEATURE_COUNT);
  isBrow[F.browL] = isBrow[F.browR] = 1;

  // Height of the brow line at a given distance from the midline. It runs
  // level from the inner end to the midline and beyond the outer end.
  function browV(a) {
    if (a <= inner[0]) return inner[1];
    if (a <= peak[0]) return lerp(inner[1], peak[1], (a - inner[0]) / (peak[0] - inner[0]));
    if (a <= outer[0]) return lerp(peak[1], outer[1], (a - peak[0]) / (outer[0] - peak[0]));
    return outer[1];
  }

  // How much a dot goes along with the brow: 1 on the brow, fading with
  // distance above and below it. Other curves do not follow at all.
  function follow(dot, a) {
    if (dot.curve) return isBrow[dot.feature] ? 1 : 0;
    const d = dot.v - browV(a);
    return d >= 0
      ? 1 - smoothstep(0, B.reachUp, d)
      : 1 - smoothstep(0, B.reachDown, -d);
  }

  const sideFade = (a) => 1 - smoothstep(outer[0], outer[0] + B.reachSide, a);

  // ---------- browRaise: the whole brow, strongest at the peak ----------
  function browRaise(dot, shift) {
    const a = Math.abs(dot.u);
    const f = follow(dot, a);
    if (f <= 0) return;
    const profile =
      lerp(0.8, 1, smoothstep(0, peak[0], a)) *
      (1 - 0.3 * smoothstep(peak[0], outer[0], a)) *
      sideFade(a);
    shift.dv = B.raise * profile * f;
  }

  // ---------- browInnerUp: inner ends only, the outer half stays ----------
  function browInnerUp(dot, shift) {
    const a = Math.abs(dot.u);
    const f = follow(dot, a);
    if (f <= 0) return;
    const profile = 1 - smoothstep(inner[0] * 0.6, peak[0], a);
    shift.dv = B.innerUp * profile * f;
  }

  // ---------- browFurrow: down and together ----------
  function browFurrow(dot, shift) {
    const a = Math.abs(dot.u);
    const f = follow(dot, a);
    if (f <= 0) return;

    const down = lerp(1, 0.5, smoothstep(inner[0], outer[0], a)) * sideFade(a);
    // Sideways pull: none on the midline, strongest at the inner end,
    // gone by the outer end.
    const pinch = smoothstep(0, 0.08, a) * (1 - smoothstep(0.15, outer[0], a));
    const between = 1 - smoothstep(0, inner[0] + 0.05, a);

    shift.dv = -B.furrowDown * down * f;
    shift.du = -Math.sign(dot.u) * B.furrowIn * pinch * f;
    shift.dh = B.furrowBulge * between * f;
  }

  return { browRaise, browInnerUp, browFurrow };
}