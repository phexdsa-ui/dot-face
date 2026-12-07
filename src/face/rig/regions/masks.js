// Soft region weights over the face map.
//
// regionWeights(out, u, v) fills out[REGION_ID.x] with a weight per region;
// the weights are never negative and add up to 1.
// regionAt(u, v) returns the id of the strongest region.

import { REGION_ID as R, REGION_COUNT } from './names.js';
import { LAYOUT } from './layout.js';
import { lerp, smoothstep, soften, softBand, softEllipse, distToPolyline } from './shapes.js';

// Call again with a changed layout to rebuild while tuning.
export function buildMasks(L = LAYOUT) {
  const ax = L.aspect;
  const { eye: e, brow: b, nose: n, mouth: m, chin: c, jaw: j } = L;

  // Eye: the opening plus lids and the hollow up to the brow.
  const eyeCu = e.center[0];
  const eyeCv = e.center[1] + (e.upper - e.lower) / 2 + 0.025;
  const eyeRu = (e.outer[0] - e.inner[0]) / 2 + 0.065;
  const eyeRv = (e.upper + e.lower) / 2 + 0.075;

  // Brow: a band along the brow line, continued to the midline so the
  // skin between the brows belongs to it too.
  const browPts = [[0, b.inner[1] - 0.01], b.inner, b.peak, b.outer];
  const browRadius = b.thickness / 2 + 0.045;

  // Nose: narrow at the bridge, widening down to the wings.
  const noseTopHalf = n.bridgeHalfWidth + 0.02;
  const noseLowHalf = n.wing[0] + 0.035;
  const noseVLo = n.base[1] - 0.03;
  const noseVHi = n.top[1] + 0.06;

  // Mouth: both lips plus a margin, including the groove under the nose.
  const mouthCv = (m.upperPeak[1] + m.lowerEdge[1]) / 2;
  const mouthRu = m.corner[0] + 0.07;
  const mouthRv = (m.upperPeak[1] - m.lowerEdge[1]) / 2 + 0.07;

  // Jaw: a band along the jawline plus the chin.
  const jawPts = [c.bottom, [c.halfWidth, c.bottom[1] + 0.015], j.mid, j.corner, j.ear];
  const jawRadius = 0.15;
  const chinRu = c.halfWidth + 0.14;
  const chinRv = c.point[1] - c.bottom[1] + 0.05;

  // Leftover area: cheek below the eye line and in front of the ear.
  const cheekVHi = e.center[1] + 0.02;
  const cheekVLo = e.center[1] - e.lower - 0.03;
  const cheekUIn = j.corner[0];
  const cheekUOut = j.ear[0];

  function regionWeights(out, u, v) {
    const a = Math.abs(u); // the face is symmetric

    const brow = soften(distToPolyline(a, v, browPts, ax), browRadius, 0.025);
    const eye = softEllipse(a, v, eyeCu, eyeCv, eyeRu, eyeRv, 0.25);

    const noseHalf = lerp(noseTopHalf, noseLowHalf, smoothstep(n.top[1], n.tip[1], v));
    const nose = soften(a, noseHalf, 0.02) * softBand(v, noseVLo, noseVHi, 0.03);

    const mouth = softEllipse(a, v, 0, mouthCv, mouthRu, mouthRv, 0.2);

    const jaw = Math.max(
      soften(distToPolyline(a, v, jawPts, ax), jawRadius, 0.04),
      softEllipse(a, v, 0, c.point[1], chinRu, chinRv, 0.2),
    );

    const rest = 1 - Math.max(brow, eye, nose, mouth, jaw);
    const cheek = rest * smoothstep(cheekVHi, cheekVLo, v) * smoothstep(cheekUOut, cheekUIn, a);
    const skull = rest - cheek;

    // The sum is at least 1, so the division is always safe.
    const sum = brow + eye + nose + mouth + jaw + rest;
    out[R.skull] = skull / sum;
    out[R.brow] = brow / sum;
    out[R.eye] = eye / sum;
    out[R.nose] = nose / sum;
    out[R.cheek] = cheek / sum;
    out[R.mouth] = mouth / sum;
    out[R.jaw] = jaw / sum;
    return out;
  }

  const scratch = new Float32Array(REGION_COUNT);

  function regionAt(u, v) {
    regionWeights(scratch, u, v);
    let best = 0;
    for (let i = 1; i < REGION_COUNT; i++) {
      if (scratch[i] > scratch[best]) best = i;
    }
    return best;
  }

  return { regionWeights, regionAt };
}

const built = buildMasks();
export const regionWeights = built.regionWeights;
export const regionAt = built.regionAt;