// Smooth interpolation over the face map that cannot overshoot.
//
// createInterp(points, values, width, { reach }) -> at(out, u, v)
//   points: Float32Array of n * 2 (u, v)
//   values: Float32Array of n * width
//   reach:  radius of one point's influence, in map units
// at() writes `width` numbers into out: the weighted mean of the values of the
// points within reach (Shepard weights, so it equals the given value at a
// point), times a fade that is 1 near the points and 0 at the edge of their
// reach. So every number stays between the smallest and the largest value
// (and 0), and it is 0 farther than reach from all points.
// Distances use LAYOUT.aspect for u, so a circle on the map looks round.

import { LAYOUT } from '../regions/layout.js';

export function createInterp(points, values, width, { reach }) {
  const n = points.length / 2;
  const a = LAYOUT.aspect;
  return function at(out, u, v) {
    out.fill(0, 0, width);
    let sum = 0, fade = 0;
    for (let i = 0; i < n; i++) {
      const d = Math.hypot((u - points[2 * i]) * a, v - points[2 * i + 1]);
      if (d >= reach) continue;
      if (d < 1e-9) { // on a point: its own value
        for (let c = 0; c < width; c++) out[c] = values[i * width + c];
        return out;
      }
      const w = ((reach - d) / (reach * d)) ** 2; // Franke and Little's Shepard weight
      const t = 1 - (d / reach) ** 2;
      fade += t * t;
      sum += w;
      for (let c = 0; c < width; c++) out[c] += w * values[i * width + c];
    }
    if (!sum) return out;
    const k = Math.min(1, fade) / sum;
    for (let c = 0; c < width; c++) out[c] *= k;
    return out;
  };
}
