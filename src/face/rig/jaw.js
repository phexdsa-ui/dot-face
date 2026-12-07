// The jaw: how much each dot follows it, and where it hinges.
// The rotation itself happens in rig.js, by jawOpen * POSE.jawMaxAngle.

import { LAYOUT, FEATURE_ID as F, FEATURE_COUNT, CURVE_BY_ID, shapes } from '../regions.js';

const { smoothstep } = shapes;

export const JAW = {
  // Virtual hinge, in head units: v is the height on the map scale, depth
  // the distance in front of the ear line. Lower than the real joint, to
  // make up for the forward slide of a real jaw.
  hinge: { v: -0.35, depth: -0.05 },
  reach: 0.235, // the blend from "stays" to "follows" spans the mouth +- this much in v
  lens: 2,      // shape of the opening: higher keeps the lips apart closer to the corners
};

// Call again after rebuilding the curves from a changed layout.
export function buildJaw(L = LAYOUT, J = JAW, curvesById = CURVE_BY_ID) {
  // Right half of the lip seam: centre, halfway point, corner.
  const pts = curvesById[F.upperLipSeam].data.pts;
  const mid = (pts.length - 1) / 2;
  const [x0, y0] = pts[mid];
  const [x1, y1] = pts[mid + 1];
  const [x2, y2] = pts[pts.length - 1];

  const cornerU = x2;
  const vTop = y0 + J.reach; // above this nothing follows the jaw
  const vBot = y0 - J.reach; // below this everything does

  // Height of the seam at a given distance from the midline.
  function seamAt(a) {
    if (a >= x2) return y2;
    return (
      (y0 * (a - x1) * (a - x2)) / ((x0 - x1) * (x0 - x2)) +
      (y1 * (a - x0) * (a - x2)) / ((x1 - x0) * (x1 - x2)) +
      (y2 * (a - x0) * (a - x1)) / ((x2 - x0) * (x2 - x1))
    );
  }

  // Curves with a fixed side: 1 = upper lip, -1 = lower lip and jaw.
  const side = new Int8Array(FEATURE_COUNT);
  side[F.upperLipEdge] = 1;
  side[F.upperLipSeam] = 1;
  side[F.lowerLipSeam] = -1;
  side[F.lowerLipEdge] = -1;
  side[F.jawline] = -1;

  // 0 = the dot stays with the skull, 1 = it swings fully with the jaw.
  function weight(dot) {
    const a = Math.abs(dot.u);
    const v = dot.v;
    const lateral = smoothstep(vTop, vBot, v);
    if (a >= cornerU) return lateral; // beside the mouth: no split

    const k = Math.pow(a / cornerU, J.lens); // 0 at the midline, 1 at the corner
    const s = side[dot.feature];
    const upper = s !== 0 ? s > 0 : v >= seamAt(a);
    return upper ? lateral * k : 1 - (1 - lateral) * k;
  }

  return { weight, hinge: J.hinge };
}