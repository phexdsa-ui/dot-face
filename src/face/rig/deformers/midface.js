// Midface deformers: noseWrinkle, cheekRaise, cheekbones, cheekboneHeight.
// Each is (dot, shift) and describes the slot at full strength (see bind.js).

import { LAYOUT, FEATURE_ID as F, FEATURE_COUNT, shapes } from '../../regions.js';

const { smoothstep } = shapes;

// Amounts in map units unless noted, tune freely. 0.01 is roughly a millimetre.
export const MIDFACE = {
  noseLift: 0.025,     // nostril wings rise
  noseTipShare: 0.4,   // the tip rises by this share of the wings' lift
  noseFlare: 0.012,    // wings move outwards
  noseCrease: 0.012,   // skin beside the bridge bunches outwards (head units)

  cheekLift: 0.035,    // cheek below the eye rises
  cheekBulge: 0.02,    // and pushes outwards (head units)
  cheekLid: 0.008,     // lower eyelid is nudged up
  cheekAt: [0.33, -0.2],             // centre of the moving area, viewer's right side
  cheekSize: { ru: 0.2, rv: 0.17 },  // its extent

  // Cheekbones (shape more than expression; Sculpt moulds them). At 1:
  boneAt: [0.5, -0.12],              // centre of the bone, viewer's right side
  boneSize: { ru: 0.17, rv: 0.09 },  // its extent: long and narrow
  boneBulge: 0.045,    // the bone stands out (head units)
  boneOut: 0.02,       // and moves outwards
  hollowAt: [0.47, -0.4],            // the hollow under it
  hollowSize: { ru: 0.15, rv: 0.11 },
  hollowDepth: 0.02,   // sinks in (head units); at -1 it fills instead
  boneLift: 0.06,      // cheekboneHeight 1: the bone rises this far
};

// Call again with a changed layout or changed amounts to rebuild.
export function buildMidface(L = LAYOUT, D = MIDFACE) {
  const n = L.nose;
  const topV = n.top[1];
  const baseV = n.base[1];
  const wingU = n.wing[0];
  const wingV = n.wing[1];

  // Where the skin bunches: beside the bridge, a third of the way down.
  const creaseU = n.bridgeHalfWidth + 0.035;
  const creaseV = topV + (n.tip[1] - topV) * 0.3;

  const isNose = new Uint8Array(FEATURE_COUNT);
  isNose[F.noseRidge] = isNose[F.nostrilL] = isNose[F.nostrilR] = 1;
  const isLowerLid = new Uint8Array(FEATURE_COUNT);
  isLowerLid[F.lowerLidL] = isLowerLid[F.lowerLidR] = 1;

  // ---------- noseWrinkle ----------
  function noseWrinkle(dot, shift) {
    if (dot.curve && !isNose[dot.feature]) return; // eyes, brows and lips stay
    const a = Math.abs(dot.u);
    const v = dot.v;
    if (a > wingU + 0.12 || v > topV || v < baseV - 0.06) return;

    // Nothing at the root of the nose, full at the height of the wings,
    // fading out just below the base. Sideways it fades into the cheek.
    const height = smoothstep(topV, wingV, v) * smoothstep(baseV - 0.06, baseV, v);
    const side = 1 - smoothstep(wingU + 0.02, wingU + 0.12, a);
    const outer = smoothstep(0, wingU, a); // 0 on the ridge, 1 at the wing

    shift.dv = D.noseLift * (D.noseTipShare + (1 - D.noseTipShare) * outer) * height * side;

    const wv = (v - wingV) / 0.07;
    shift.du = Math.sign(dot.u) * D.noseFlare * smoothstep(0.03, wingU, a) * Math.exp(-wv * wv) * side;

    const cu = (a - creaseU) / 0.05;
    const cv = (v - creaseV) / 0.1;
    shift.dh = D.noseCrease * Math.exp(-(cu * cu + cv * cv));
  }

  // ---------- cheekRaise ----------
  const [cheekU, cheekV] = D.cheekAt;

  function cheekRaise(dot, shift) {
    if (dot.curve) {
      // Of all curves, only the lower eyelid goes along.
      if (isLowerLid[dot.feature]) shift.dv = D.cheekLid * 4 * dot.a * (1 - dot.a);
      return;
    }
    const gu = (Math.abs(dot.u) - cheekU) / D.cheekSize.ru;
    const gv = (dot.v - cheekV) / D.cheekSize.rv;
    const d2 = gu * gu + gv * gv;
    if (d2 > 6) return; // too far away to matter
    const g = Math.exp(-d2);
    shift.dv = D.cheekLift * g;
    shift.dh = D.cheekBulge * g;
  }

  // ---------- cheekbones, cheekboneHeight ----------
  // Only skin moves: the eyes and lips keep their places.
  const gauss = (dot, [cu, cv], { ru, rv }) => {
    const gu = (Math.abs(dot.u) - cu) / ru;
    const gv = (dot.v - cv) / rv;
    const d2 = gu * gu + gv * gv;
    return d2 > 6 ? 0 : Math.exp(-d2);
  };

  function cheekbones(dot, shift) {
    if (dot.curve) return;
    const bone = gauss(dot, D.boneAt, D.boneSize);
    const hollow = gauss(dot, D.hollowAt, D.hollowSize);
    if (!bone && !hollow) return;
    shift.dh = D.boneBulge * bone - D.hollowDepth * hollow;
    shift.du = Math.sign(dot.u) * D.boneOut * bone;
  }

  function cheekboneHeight(dot, shift) {
    if (dot.curve) return;
    // The bone with a wider skirt, so the skin around it slides along.
    const g = gauss(dot, D.boneAt, { ru: D.boneSize.ru * 1.3, rv: D.boneSize.rv * 1.8 });
    if (g) shift.dv = D.boneLift * g;
  }

  return { noseWrinkle, cheekRaise, cheekbones, cheekboneHeight };
}