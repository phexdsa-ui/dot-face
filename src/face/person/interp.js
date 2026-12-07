// Smooth interpolation over the face map. Gaussian radial basis functions.
//
// createInterp(points, values, width, { reach }) -> at(out, u, v)
//   points: Float32Array of n * 2 (u, v)
//   values: Float32Array of n * width
//   reach:  width of one point's influence, in map units
// at() writes `width` numbers into out. It equals the given values at the
// points and fades to 0 beyond about 3 * reach from all points.
// Distances use LAYOUT.aspect for u, so a circle on the map looks round.

import { LAYOUT } from '../regions/layout.js';

// Solves A x = B in place (A: n x n, B: n x w, row arrays) with partial pivoting.
function solve(A, B) {
  const n = A.length;
  for (let c = 0; c < n; c++) {
    let best = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[best][c])) best = r;
    [A[c], A[best]] = [A[best], A[c]];
    [B[c], B[best]] = [B[best], B[c]];
    for (let r = c + 1; r < n; r++) {
      const f = A[r][c] / A[c][c];
      if (!f) continue;
      for (let k = c; k < n; k++) A[r][k] -= f * A[c][k];
      for (let k = 0; k < B[r].length; k++) B[r][k] -= f * B[c][k];
    }
  }
  for (let c = n - 1; c >= 0; c--) {
    for (let k = 0; k < B[c].length; k++) {
      let s = B[c][k];
      for (let j = c + 1; j < n; j++) s -= A[c][j] * B[j][k];
      B[c][k] = s / A[c][c];
    }
  }
  return B;
}

export function createInterp(points, values, width, { reach }) {
  const n = points.length / 2;
  const a = LAYOUT.aspect;
  const k = (du, dv) => Math.exp(-((du * a) ** 2 + dv ** 2) / (reach * reach));
  const A = [];
  const B = [];
  for (let i = 0; i < n; i++) {
    A.push(Array.from({ length: n }, (_, j) =>
      k(points[2 * i] - points[2 * j], points[2 * i + 1] - points[2 * j + 1]) + (i === j ? 1e-9 : 0)));
    B.push(Array.from(values.subarray(i * width, (i + 1) * width)));
  }
  const W = solve(A, B);
  return function at(out, u, v) {
    out.fill(0, 0, width);
    for (let i = 0; i < n; i++) {
      const g = k(u - points[2 * i], v - points[2 * i + 1]);
      for (let c = 0; c < width; c++) out[c] += g * W[i][c];
    }
    return out;
  };
}
