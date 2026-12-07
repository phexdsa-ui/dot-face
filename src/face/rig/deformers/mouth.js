// Mouth deformers: smileUp, smileDown, mouthWide, mouthRound, lipPress,
// upperLipRaise. Each is (dot, shift) and describes the slot at full
// strength (see bind.js). The jaw is separate (jaw.js).

import { FEATURE_ID as F, FEATURE_COUNT, CURVE_BY_ID, shapes } from '../../regions.js';

const { smoothstep } = shapes;

// Amounts in map units unless noted, tune freely. 0.01 is roughly a millimetre.
export const MOUTH = {
  smileUp: 0.06,     // corners rise
  smileOut: 0.05,    // corners move outwards
  smileBulge: 0.012, // cheek beside the corner bunches outwards (head units)
  frownDown: 0.045,  // corners drop
  frownOut: 0.01,
  curl: 1.6,         // higher keeps the middle of the lips flatter in a smile or frown

  wideOut: 0.06,     // corners stretch sideways
  wideThin: 0.25,    // lips lose this share of their height

  roundIn: 0.085,    // corners move towards the midline
  roundOut: 0.035,   // lips push forward (head units)
  roundThick: 0.25,  // lips gain this share of their height
  roundOpen: 0.01,   // each lip moves this far from the seam in the middle

  pressThin: 0.45,   // lips lose this share of their height
  pressFlat: 0.012,  // lips flatten (head units)
  pressIn: 0.01,

  raiseUp: 0.04,     // upper lip lifts in the middle
  raiseOut: 0.008,   // and curls outwards slightly (head units)

  lipBand: 0.09,     // half-height of the zone that moves as "the lips"
  reachV: 0.3,       // skin above and below the seam that still follows
  reachSide: 0.25,   // skin beyond the corners that still follows
};

// Call again after rebuilding the curves from a changed layout.
export function buildMouth(M = MOUTH, curvesById = CURVE_BY_ID) {
  // Right half of the lip seam: centre, halfway point, corner.
  const pts = curvesById[F.upperLipSeam].data.pts;
  const mid = (pts.length - 1) / 2;
  const [x0, y0] = pts[mid];
  const [x1, y1] = pts[mid + 1];
  const [x2, y2] = pts[pts.length - 1];
  const cu = x2; // distance of the corner from the midline

  // Height of the seam at a given distance from the midline (as in jaw.js).
  function seamAt(a) {
    if (a >= x2) return y2;
    return (
      (y0 * (a - x1) * (a - x2)) / ((x0 - x1) * (x0 - x2)) +
      (y1 * (a - x0) * (a - x2)) / ((x1 - x0) * (x1 - x2)) +
      (y2 * (a - x0) * (a - x1)) / ((x2 - x0) * (x2 - x1))
    );
  }

  // Curves with a fixed lip: 1 = upper, -1 = lower. Skin goes by position.
  const side = new Int8Array(FEATURE_COUNT);
  side[F.upperLipEdge] = 1;
  side[F.upperLipSeam] = 1;
  side[F.lowerLipSeam] = -1;
  side[F.lowerLipEdge] = -1;

  // Set by locate() for the dot being handled.
  let a = 0; // distance from the midline
  let y = 0; // height above the seam

  // Returns false if the dot is too far from the mouth to be affected.
  function locate(dot) {
    a = Math.abs(dot.u);
    if (a > cu + M.reachSide) return false;
    y = dot.v - seamAt(a);
    return Math.abs(y) < M.reachV;
  }

  const lipOf = (dot) => {
    const s = side[dot.feature];
    return s !== 0 ? s : y >= 0 ? 1 : -1;
  };

  // Vertical falloffs: 1 on the lips, then fading.
  const band = () => 1 - smoothstep(M.lipBand, M.lipBand * 2, Math.abs(y)); // lips only
  const near = () => 1 - smoothstep(M.lipBand, M.reachV, Math.abs(y));      // lips and skin

  // Sideways profiles. Beyond the corner all of them fade into the cheek.
  const fade = () => 1 - smoothstep(0, M.reachSide, a - cu);
  const within = () => (a <= cu ? 1 : fade());                        // 1 between the corners
  const along = () => (a <= cu ? a / cu : fade());                    // 0 midline -> 1 corner
  const curl = () => (a <= cu ? Math.pow(a / cu, M.curl) : fade());   // same, flatter middle

  // Corners pulled up or down, and outwards. Shared by smile and frown.
  function pull(dot, shift, up, out) {
    if (!locate(dot)) return;
    const f = near();
    shift.du = Math.sign(dot.u) * out * along() * f;
    shift.dv = up * curl() * f;
  }

  // ---------- smile ----------
  function smileUp(dot, shift) {
    pull(dot, shift, M.smileUp, M.smileOut);
    // The cheek above and beside the corner bunches up.
    const bu = (Math.abs(dot.u) - (cu + 0.08)) / 0.14;
    const bv = (dot.v - (y2 + 0.16)) / 0.12;
    const bulge = Math.exp(-(bu * bu + bv * bv));
    if (bulge > 0.01) shift.dh = M.smileBulge * bulge;
  }

  function smileDown(dot, shift) {
    pull(dot, shift, -M.frownDown, M.frownOut);
  }

  // ---------- wide: stretched sideways, lips thinner ----------
  function mouthWide(dot, shift) {
    if (!locate(dot)) return;
    shift.du = Math.sign(dot.u) * M.wideOut * along() * near();
    shift.dv = -y * M.wideThin * band() * within();
  }

  // ---------- round: narrower, fuller, pushed forward, slightly open ----------
  function mouthRound(dot, shift) {
    if (!locate(dot)) return;
    const f = near();
    const b = band();
    shift.du = -Math.sign(dot.u) * M.roundIn * along() * f;
    let dv = y * M.roundThick * b * within();
    if (a < cu) {
      const x = a / cu;
      dv += lipOf(dot) * M.roundOpen * (1 - x * x) * b; // lips part in the middle
    }
    shift.dv = dv;
    shift.dh = M.roundOut * (1 - smoothstep(0.5, 1.3, a / cu)) * f;
  }

  // ---------- press: lips rolled in and flattened ----------
  function lipPress(dot, shift) {
    if (!locate(dot)) return;
    const b = band() * within();
    shift.dv = -y * M.pressThin * b;
    shift.dh = -M.pressFlat * b;
    shift.du = -Math.sign(dot.u) * M.pressIn * along() * near();
  }

  // ---------- upper lip raise: upper lip only, corners stay ----------
  function upperLipRaise(dot, shift) {
    if (!locate(dot) || a >= cu || y > 0.2) return;
    if (lipOf(dot) < 0) return;
    const x = a / cu;
    const q = 1 - x * x; // strongest in the middle, nothing at the corners
    // The skin between lip and nose is compressed; the nose itself stays.
    shift.dv = M.raiseUp * q * (1 - smoothstep(M.lipBand, 0.2, Math.max(y, 0)));
    shift.dh = M.raiseOut * q * band();
  }

  return { smileUp, smileDown, mouthWide, mouthRound, lipPress, upperLipRaise };
}