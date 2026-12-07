// Small 2D helpers on the face map. Pure functions, no imports.
//
// Points are [u, v] pairs. Functions that produce a point write into `out`
// and return it. `ax` scales u so that distances are measured evenly in both
// directions; pass LAYOUT.aspect, or leave it at 1 for raw map distances.

// ---------- scalars ----------

export function clamp(x, lo, hi) {
  return x < lo ? lo : x > hi ? hi : x;
}

export function saturate(x) {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

// 0 at e0, 1 at e1, smooth in between. Also works with e0 > e1 (falling edge).
export function smoothstep(e0, e1, x) {
  if (e0 === e1) return x < e0 ? 0 : 1;
  const t = saturate((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

// ---------- soft shapes: weights from 0 to 1 ----------

// Turns a distance into a weight: 1 well inside the radius, exactly 0.5 at
// the radius, 0 beyond radius + soft.
export function soften(d, radius, soft) {
  if (soft <= 0) return d <= radius ? 1 : 0;
  return 1 - smoothstep(radius - soft, radius + soft, d);
}

// 1 between lo and hi, 0.5 at both edges.
export function softBand(x, lo, hi, soft) {
  return soften(Math.abs(x - (lo + hi) / 2), (hi - lo) / 2, soft);
}

// 1 inside the ellipse, 0.5 on its outline. `soft` is a fraction of the
// radius: 0.2 means the border is spread over 20% either side of the outline.
export function softEllipse(u, v, cu, cv, ru, rv, soft) {
  const d = Math.hypot((u - cu) / ru, (v - cv) / rv);
  return soften(d, 1, soft);
}

// ---------- distances ----------

export function distToSegment(u, v, a, b, ax = 1) {
  const px = (u - a[0]) * ax;
  const py = v - a[1];
  const sx = (b[0] - a[0]) * ax;
  const sy = b[1] - a[1];
  const len2 = sx * sx + sy * sy;
  const t = len2 > 0 ? saturate((px * sx + py * sy) / len2) : 0;
  return Math.hypot(px - sx * t, py - sy * t);
}

export function distToPolyline(u, v, pts, ax = 1) {
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const d = distToSegment(u, v, pts[i], pts[i + 1], ax);
    if (d < best) best = d;
  }
  return best;
}

// ---------- points and curves ----------

export function lerp2(out, a, b, t) {
  out[0] = a[0] + (b[0] - a[0]) * t;
  out[1] = a[1] + (b[1] - a[1]) * t;
  return out;
}

// Angle 0 is towards +u, a quarter turn is towards +v.
export function ellipsePoint(out, cu, cv, ru, rv, angle) {
  out[0] = cu + ru * Math.cos(angle);
  out[1] = cv + rv * Math.sin(angle);
  return out;
}

// Arch from p0 to p2, pulled towards p1. At t = 0.5 the curve is halfway
// between the straight line and p1.
export function quadBezier(out, p0, p1, p2, t) {
  const s = 1 - t;
  const a = s * s;
  const b = 2 * s * t;
  const c = t * t;
  out[0] = a * p0[0] + b * p1[0] + c * p2[0];
  out[1] = a * p0[1] + b * p1[1] + c * p2[1];
  return out;
}

// Smooth curve through every point of pts (Catmull-Rom), t from 0 to 1.
// Needs at least two points. Each segment covers an equal share of t.
export function spline(out, pts, t) {
  const n = pts.length - 1;
  const x = saturate(t) * n;
  const i = Math.min(Math.floor(x), n - 1);
  const f = x - i;
  const f2 = f * f;
  const f3 = f2 * f;
  const p0 = pts[Math.max(i - 1, 0)];
  const p1 = pts[i];
  const p2 = pts[i + 1];
  const p3 = pts[Math.min(i + 2, n)];
  for (let k = 0; k < 2; k++) {
    out[k] = 0.5 * (
      2 * p1[k] +
      (p2[k] - p0[k]) * f +
      (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * f2 +
      (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * f3
    );
  }
  return out;
}

const _a = [0, 0];
const _b = [0, 0];

// Direction of travel of any curve at t, by sampling just before and after.
// `point` is a function (out, t) => out. The result is not normalised.
export function tangentOf(out, point, t, eps = 1e-3) {
  const t0 = Math.max(0, t - eps);
  const t1 = Math.min(1, t + eps);
  point(_a, t0);
  point(_b, t1);
  const dt = t1 - t0 || 1;
  out[0] = (_b[0] - _a[0]) / dt;
  out[1] = (_b[1] - _a[1]) / dt;
  return out;
}

// Step across a curve: the returned vector is perpendicular to the tangent
// and one v-unit long on the face. For a curve running towards +u it points
// towards +v. `out` may be the same array as `tangent`.
export function normalOf(out, tangent, ax = 1) {
  const tx = tangent[0] * ax;
  const ty = tangent[1];
  const len = Math.hypot(tx, ty) || 1;
  out[0] = -ty / len / ax;
  out[1] = tx / len;
  return out;
}

// ---------- arc length ----------

// Measures a curve so that dots can be spread evenly along it.
// Returns { cum, length, steps }: cum[i] is the share of the total length
// reached at t = i / steps.
export function arcTable(point, steps = 64, ax = 1) {
  const cum = new Float32Array(steps + 1);
  point(_a, 0);
  let px = _a[0] * ax;
  let py = _a[1];
  for (let i = 1; i <= steps; i++) {
    point(_a, i / steps);
    const x = _a[0] * ax;
    const y = _a[1];
    cum[i] = cum[i - 1] + Math.hypot(x - px, y - py);
    px = x;
    py = y;
  }
  const length = cum[steps];
  if (length > 0) for (let i = 1; i <= steps; i++) cum[i] /= length;
  return { cum, length, steps };
}

// s is a share of the curve's length (0 to 1); returns the matching t.
export function tAtArc(arc, s) {
  const { cum, steps } = arc;
  s = saturate(s);
  let lo = 0;
  let hi = steps;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] < s) lo = mid;
    else hi = mid;
  }
  const span = cum[hi] - cum[lo];
  const f = span > 0 ? (s - cum[lo]) / span : 0;
  return (lo + f) / steps;
}

// ---------- mirroring ----------

// Copies a list of points to the other half of the face (side = -1), or
// simply copies it (side = 1). The order of the points is kept, so t still
// runs from the midline outwards on both sides.
export function mirrorPoints(pts, side) {
  return pts.map((p) => [p[0] * side + 0, p[1]]); // + 0 turns -0 into 0
}