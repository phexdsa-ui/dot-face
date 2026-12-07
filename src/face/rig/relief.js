// Height of the facial features above the smooth head, over the face map.
//
// height(u, v) is in head units (1 = half the head's height), positive
// outwards. It describes the neutral face only; expressions are added later
// by the deformers.

import { LAYOUT, shapes } from '../regions.js';

const { lerp, saturate, smoothstep, soften, distToPolyline } = shapes;

// How strongly each feature stands out, in head units. Tune freely;
// 0.01 is roughly one millimetre on a real head.
export const RELIEF = {
  noseRoot: 0.02,      // ridge height between the eyes
  noseTip: 0.21,       // ridge height at the tip
  noseBase: 0.07,      // where the nose meets the upper lip
  tipBall: 0.03,       // extra roundness of the tip
  wing: 0.06,          // nostril wings
  socket: -0.06,       // eye sockets
  eyeball: 0.035,      // bulge of the eye inside the socket
  browRidge: 0.035,
  cheekbone: 0.04,
  cheekHollow: -0.02,
  muzzle: 0.035,       // roundness of the mouth area over the teeth
  upperLip: 0.04,
  lowerLip: 0.045,
  underLip: -0.025,    // groove between lower lip and chin
  mouthCorner: -0.015,
  chin: 0.06,
};

// Round bump: 1 at the centre, about 0.37 at the given radii, then fading.
function bump(a, v, cu, cv, ru, rv) {
  const dx = (a - cu) / ru;
  const dy = (v - cv) / rv;
  return Math.exp(-(dx * dx + dy * dy));
}

// Call again with a changed layout or changed amounts to rebuild.
export function buildRelief(L = LAYOUT, A = RELIEF) {
  const ax = L.aspect;
  const { eye: e, brow: b, nose: n, mouth: m, chin: c, cheek } = L;

  const noseTop = n.top[1];
  const noseTip = n.tip[1];
  const noseBase = n.base[1];

  const browPts = [[0, b.inner[1] - 0.01], b.inner, b.peak, b.outer];

  const seamV = m.center[1];
  const upperTopV = (m.upperDip[1] + m.upperPeak[1]) / 2;
  const upperMidV = (seamV + upperTopV) / 2;
  const upperSigma = (upperTopV - seamV) * 0.35;
  const lowerMidV = (seamV + m.lowerEdge[1]) / 2;
  const lowerSigma = (seamV - m.lowerEdge[1]) * 0.28;

  // Ridge of the nose: grows from the root to the tip, then drops to the base.
  function nose(a, v) {
    if (v > noseTop + 0.06 || v < noseBase - 0.06) return 0;
    let mid;
    let half;
    if (v >= noseTip) {
      const t = saturate((noseTop - v) / (noseTop - noseTip)); // 0 root, 1 tip
      mid = lerp(A.noseRoot, A.noseTip, Math.pow(t, 1.2)) * smoothstep(noseTop + 0.05, noseTop, v);
      half = lerp(n.bridgeHalfWidth, n.wing[0], t * t);        // flares near the tip
    } else {
      const t = saturate((noseTip - v) / (noseTip - noseBase)); // 0 tip, 1 base
      mid = lerp(A.noseTip, A.noseBase, smoothstep(0, 1, t)) * smoothstep(noseBase - 0.05, noseBase, v);
      half = n.wing[0];
    }
    const x = a / half;
    return mid * Math.exp(-1.4 * x * x);
  }

  // One lip: a ridge that thins and flattens towards the corner of the mouth.
  function lip(a, v, midV, sigma, amount) {
    const x = a / m.corner[0];
    if (x >= 1) return 0;
    const fade = 1 - x * x;
    const centre = lerp(seamV, midV, 0.3 + 0.7 * fade);
    const d = (v - centre) / (sigma * (0.4 + 0.6 * fade));
    return amount * fade * Math.exp(-0.5 * d * d);
  }

  function height(u, v) {
    const a = Math.abs(u); // the face is symmetric
    let h = 0;

    // Nose
    h += nose(a, v);
    h += A.tipBall * bump(a, v, 0, noseTip + 0.012, 0.075, 0.055);
    h += A.wing * bump(a, v, n.wing[0] - 0.02, n.wing[1], 0.05, 0.045);

    // Eyes and brows
    h += A.socket * bump(a, v, e.center[0], e.center[1] + 0.01, 0.16, 0.1);
    h += A.eyeball * bump(a, v, e.center[0], e.center[1], 0.105, 0.06);
    h += A.browRidge
      * soften(distToPolyline(a, v, browPts, ax), 0.03, 0.045)
      * (1 - 0.5 * smoothstep(b.peak[0], b.outer[0], a));

    // Cheeks
    h += A.cheekbone * bump(a, v, cheek.bone[0], cheek.bone[1], 0.22, 0.13);
    h += A.cheekHollow * bump(a, v, cheek.hollow[0], cheek.hollow[1], 0.2, 0.17);

    // Mouth
    h += A.muzzle * bump(a, v, 0, seamV + 0.01, m.corner[0] + 0.05, 0.13);
    h += lip(a, v, upperMidV, upperSigma, A.upperLip);
    h += lip(a, v, lowerMidV, lowerSigma, A.lowerLip);
    h += A.underLip * bump(a, v, 0, m.lowerEdge[1] - 0.05, 0.13, 0.035);
    h += A.mouthCorner * bump(a, v, m.corner[0] + 0.015, m.corner[1], 0.04, 0.04);

    // Chin
    h += A.chin * bump(a, v, 0, c.point[1], c.halfWidth + 0.03, 0.1);

    return h;
  }

  return { height };
}

const built = buildRelief();
export const reliefHeight = built.height;