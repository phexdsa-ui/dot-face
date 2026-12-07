// How densely the skin is covered with dots, over the face map.
//
// density(u, v) returns 0..1. The sampler uses it as an acceptance
// probability: 1 = always place a dot here, 0 = never.
// It only concerns skin dots; curve dots get their places from curves.js.

import { REGION_ID as R, REGION_COUNT, FEATURE_ID as F } from './names.js';
import { LAYOUT } from './layout.js';
import { lerp, saturate, smoothstep, softEllipse } from './shapes.js';
import { CURVE_BY_ID } from './curves.js';
import { regionWeights as defaultWeights } from './masks.js';

// Relative skin density per region; 1 is the densest. Tune freely.
export const LEVEL = {
  skull: 0.4,
  brow: 0.7,
  eye: 1,
  nose: 0.9,
  cheek: 0.5,
  mouth: 1,
  jaw: 0.6,
};

// Tabulates v as a function of u along part of a curve, so "is this point
// above or below the curve?" becomes one lookup. u must grow from t0 to t1.
function heightTable(curve, t0, t1, cells = 96) {
  const N = 192;
  const us = new Float32Array(N + 1);
  const vs = new Float32Array(N + 1);
  const p = [0, 0];
  for (let i = 0; i <= N; i++) {
    curve.point(p, lerp(t0, t1, i / N));
    us[i] = i > 0 ? Math.max(p[0], us[i - 1]) : p[0]; // forgive tiny back-steps
    vs[i] = p[1];
  }

  const uMin = us[0];
  const uMax = us[N];
  const table = new Float32Array(cells + 1);
  let j = 0;
  for (let k = 0; k <= cells; k++) {
    const u = lerp(uMin, uMax, k / cells);
    while (j < N - 1 && us[j + 1] < u) j++;
    const span = us[j + 1] - us[j];
    table[k] = span > 0 ? lerp(vs[j], vs[j + 1], saturate((u - us[j]) / span)) : vs[j];
  }

  return {
    uMin,
    uMax,
    // Outside the range, the value at the nearest end is returned.
    at(u) {
      const x = saturate((u - uMin) / (uMax - uMin)) * cells;
      const i = Math.min(Math.floor(x), cells - 1);
      return lerp(table[i], table[i + 1], x - i);
    },
  };
}

// Call again after rebuilding curves and masks from a changed layout.
export function buildDensity(L = LAYOUT, curves = CURVE_BY_ID, weights = defaultWeights) {
  const { scan, nose } = L;

  // The viewer's right half is enough; the left is looked up through |u|.
  const upperLid = heightTable(curves[F.upperLidR], 0, 1);
  const lowerLid = heightTable(curves[F.lowerLidR], 0, 1);
  const jawline = heightTable(curves[F.jawline], 0.5, 1); // chin to ear

  const level = new Float32Array(REGION_COUNT);
  for (const [name, value] of Object.entries(LEVEL)) level[R[name]] = value;
  const w = new Float32Array(REGION_COUNT);

  function density(u, v) {
    const a = Math.abs(u);

    // 1. Limits of the frontal scan: fades behind the ears and over the crown.
    let d = smoothstep(scan.uEnd, scan.uFull, a) * smoothstep(scan.vEnd, scan.vFull, v);
    if (d <= 0) return 0;

    // 2. Nothing below the jawline.
    d *= smoothstep(-0.01, 0.015, v - jawline.at(a));
    if (d <= 0) return 0;

    // 3. The eye opening between the lids stays empty.
    if (a > upperLid.uMin && a < upperLid.uMax) {
      const inside = Math.min(upperLid.at(a) - v, v - lowerLid.at(a));
      d *= 1 - smoothstep(-0.004, 0.004, inside);
    }

    // 4. Nostrils are dark too.
    d *= 1 - softEllipse(a, v, nose.nostril[0], nose.nostril[1],
      nose.nostrilSize.ru, nose.nostrilSize.rv, 0.3);
    if (d <= 0) return 0;

    // 5. Brightness of the area, blended from the region weights.
    weights(w, u, v);
    let base = 0;
    for (let i = 0; i < REGION_COUNT; i++) base += w[i] * level[i];
    return d * base;
  }

  // The box the sampler draws random positions from.
  const bounds = {
    uMin: -scan.uEnd,
    uMax: scan.uEnd,
    vMin: L.chin.bottom[1] - 0.02,
    vMax: scan.vEnd,
  };

  return { density, bounds };
}

const built = buildDensity();
export const density = built.density;
export const DENSITY_BOUNDS = built.bounds;