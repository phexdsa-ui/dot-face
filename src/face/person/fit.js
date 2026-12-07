// Lays a person's face landmarks onto the built-in face. Pure maths.
//
// fitAnchors(landmarks, { width, height, mirror, limit, surface, anchors })
//   landmarks: MediaPipe list of { x, y, z }, normalised, y down, z in picture widths,
//              always from the raw (unmirrored) camera picture.
//   mirror:    the dot face becomes the person's mirror image, as in a mirrored
//              preview: x is flipped and each anchor takes its partner's landmark.
//   Returns null when the input is unusable (missing list, missing or
//   non finite value, size not above 0). Else { diff, uncut, turn, toPicture }:
//   uncut: Float32Array n * 3, person minus built-in per anchor, in head units,
//          head axes (+x viewer's right, +y up, +z towards the viewer).
//   diff:  uncut with each vector cut to length `limit` (the same without limit).
//   turn:  { yaw, pitch, roll } in radians, the rotation the fit removed, in
//          the angle order of poseFromMatrix in plugins/facetrack.js. Only the
//          sizes are meant to be used; the signs are not checked against it.
//   toPicture(out, x, y, z): a world point of the built-in face to pixels
//          [px, py] of the raw picture, also under mirror.
// The fit is a least squares similarity (scale, rotation, shift) from the
// built-in anchors to the person's, found with Horn's quaternion method.

import { SURFACE } from '../rig/surface.js';
import { ANCHORS } from './anchors.js';

// Eigenvectors of a symmetric 4 x 4 matrix by Jacobi sweeps; returns the one of the largest eigenvalue.
function topEigenvector(a) {
  const v = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]];
  for (let sweep = 0; sweep < 30; sweep++) {
    let off = 0;
    for (let p = 0; p < 3; p++) for (let q = p + 1; q < 4; q++) off += a[p][q] * a[p][q];
    if (off < 1e-24) break;
    for (let p = 0; p < 3; p++) {
      for (let q = p + 1; q < 4; q++) {
        if (Math.abs(a[p][q]) < 1e-30) continue;
        const th = (a[q][q] - a[p][p]) / (2 * a[p][q]);
        const t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1));
        const c = 1 / Math.sqrt(t * t + 1), s = t * c;
        for (let k = 0; k < 4; k++) {
          const kp = a[k][p], kq = a[k][q];
          a[k][p] = c * kp - s * kq; a[k][q] = s * kp + c * kq;
        }
        for (let k = 0; k < 4; k++) {
          const pk = a[p][k], qk = a[q][k];
          a[p][k] = c * pk - s * qk; a[q][k] = s * pk + c * qk;
        }
        for (let k = 0; k < 4; k++) {
          const kp = v[k][p], kq = v[k][q];
          v[k][p] = c * kp - s * kq; v[k][q] = s * kp + c * kq;
        }
      }
    }
  }
  let best = 0;
  for (let i = 1; i < 4; i++) if (a[i][i] > a[best][best]) best = i;
  return [v[0][best], v[1][best], v[2][best], v[3][best]];
}

// Rotation matrix (row arrays) of a unit quaternion.
function matrixOf([w, x, y, z]) {
  return [
    [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)],
    [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)],
    [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)],
  ];
}

const apply = (R, p) => [
  R[0][0] * p[0] + R[0][1] * p[1] + R[0][2] * p[2],
  R[1][0] * p[0] + R[1][1] * p[1] + R[1][2] * p[2],
  R[2][0] * p[0] + R[2][1] * p[1] + R[2][2] * p[2],
];
const applyT = (R, p) => [
  R[0][0] * p[0] + R[1][0] * p[1] + R[2][0] * p[2],
  R[0][1] * p[0] + R[1][1] * p[1] + R[2][1] * p[2],
  R[0][2] * p[0] + R[1][2] * p[1] + R[2][2] * p[2],
];

export function fitAnchors(landmarks, {
  width, height, mirror = false, limit, surface = SURFACE, anchors = ANCHORS,
}) {
  if (!landmarks || !(width > 0) || !(height > 0)) return null;
  const n = anchors.length;
  const A = [], P = []; // built-in (world units) and person (picture pixels, head axes)
  const tmp = [0, 0, 0];
  for (const a of anchors) {
    const l = landmarks[mirror && a.partner !== undefined ? anchors[a.partner].landmark : a.landmark];
    if (!l) return null;
    const p = [((mirror ? 1 - l.x : l.x)) * width, -l.y * height, -l.z * width];
    if (!p.every(Number.isFinite)) return null;
    surface.neutral(tmp, a.u, a.v);
    if (!tmp.every(Number.isFinite)) return null;
    A.push([tmp[0], tmp[1], tmp[2]]);
    P.push(p);
  }
  const mean = (L) => [0, 1, 2].map((k) => L.reduce((s, p) => s + p[k], 0) / n);
  const ca = mean(A), cp = mean(P);
  const S = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]; // S[i][j] = sum a_i * p_j
  let varA = 0;
  for (let k = 0; k < n; k++) {
    const a = [A[k][0] - ca[0], A[k][1] - ca[1], A[k][2] - ca[2]];
    const p = [P[k][0] - cp[0], P[k][1] - cp[1], P[k][2] - cp[2]];
    varA += a[0] * a[0] + a[1] * a[1] + a[2] * a[2];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) S[i][j] += a[i] * p[j];
  }
  if (!(varA > 0)) return null;
  const [sxx, sxy, sxz] = S[0], [syx, syy, syz] = S[1], [szx, szy, szz] = S[2];
  const R = matrixOf(topEigenvector([
    [sxx + syy + szz, syz - szy, szx - sxz, sxy - syx],
    [syz - szy, sxx - syy - szz, sxy + syx, szx + sxz],
    [szx - sxz, sxy + syx, -sxx + syy - szz, syz + szy],
    [sxy - syx, szx + sxz, syz + szy, -sxx - syy + szz],
  ]));
  // Scale: how much of the person's spread the rotated built-in face explains.
  let dot = 0;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) dot += R[j][i] * S[i][j];
  const s = dot / varA;
  if (!(s > 0)) return null;
  const t = [0, 1, 2].map((k) => cp[k] - s * apply(R, ca)[k]);

  // Person back into the built-in face's frame, minus the built-in, in head units.
  const diff = new Float32Array(n * 3), uncut = new Float32Array(n * 3);
  const k = 1 / surface.scale;
  for (let i = 0; i < n; i++) {
    const b = applyT(R, [(P[i][0] - t[0]) / s, (P[i][1] - t[1]) / s, (P[i][2] - t[2]) / s]);
    let d = [(b[0] - A[i][0]) * k, (b[1] - A[i][1]) * k, (b[2] - A[i][2]) * k];
    uncut.set(d, i * 3);
    const len = Math.hypot(d[0], d[1], d[2]);
    if (limit !== undefined && len > limit) d = d.map((c) => (c * limit) / len);
    diff.set(d, i * 3);
  }

  const turn = {
    yaw: Math.atan2(R[0][2], R[2][2]),
    pitch: Math.asin(Math.max(-1, Math.min(1, -R[1][2]))),
    roll: Math.atan2(R[1][0], R[1][1]),
  };

  function toPicture(out, x, y, z) {
    const q = apply(R, [x, y, z]);
    const X = s * q[0] + t[0], Y = s * q[1] + t[1];
    out[0] = mirror ? width - X : X;
    out[1] = -Y;
    return out;
  }
  return { diff, uncut, turn, toPicture };
}
