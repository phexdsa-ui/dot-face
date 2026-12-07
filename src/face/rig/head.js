// Smooth head form without features: face map (u, v) -> 3D.
//
// Head units: 1 = half the height of the head (chin to crown is 2).
// World units: head units * scale. Axes as in camera.js: +Y up, the face
// looks along +Z, +X is the viewer's right. u = 0 is the midline, u = 1 the
// ear line (a quarter turn round the head); v = -1 chin, v = 1 crown.

export const HEAD_FORM = {
  scale: 0.85,     // world units per head unit; keeps the head inside radius 1
  pivot: 0.2,      // origin sits this far in front of the ear line (head units)
  boxiness: 0.25,  // 0 = elliptical slices; higher = flatter front, squarer sides
  domeStart: 0.3,  // v above which the skull closes towards the crown

  // One row per height: [v, half-width at the ear line, depth from the ear
  // line to the front of the face], in head units. Values in between are
  // interpolated smoothly.
  profile: [
    [-1.0, 0.48, 0.65],   // bottom of the chin
    [-0.86, 0.47, 0.72],
    [-0.6, 0.46, 0.78],   // mouth and angle of the jaw
    [-0.35, 0.53, 0.8],   // base of the nose
    [-0.1, 0.6, 0.8],     // cheekbones
    [0.05, 0.63, 0.8],    // eyes
    [0.25, 0.65, 0.82],   // brow
    [1.0, 0.65, 0.82],    // constant above; the dome does the closing
  ],
};

// Smooth interpolation through one column of the profile table.
function makeProfile(rows, column) {
  const n = rows.length;
  const k = rows.map((r) => r[0]);
  const p = rows.map((r) => r[column]);
  const m = p.map((_, i) => {
    const a = Math.max(i - 1, 0);
    const b = Math.min(i + 1, n - 1);
    return (p[b] - p[a]) / (k[b] - k[a]);
  });

  return (v) => {
    if (v <= k[0]) return p[0];
    if (v >= k[n - 1]) return p[n - 1];
    let i = 0;
    while (v > k[i + 1]) i++;
    const span = k[i + 1] - k[i];
    const t = (v - k[i]) / span;
    const t2 = t * t;
    const t3 = t2 * t;
    return (
      (2 * t3 - 3 * t2 + 1) * p[i] +
      (t3 - 2 * t2 + t) * span * m[i] +
      (3 * t2 - 2 * t3) * p[i + 1] +
      (t3 - t2) * span * m[i + 1]
    );
  };
}

// Call again with a changed form to rebuild while tuning.
export function buildHead(form = HEAD_FORM) {
  const widthAt = makeProfile(form.profile, 1);
  const depthAt = makeProfile(form.profile, 2);
  const { scale, pivot, boxiness, domeStart } = form;
  const HALF_PI = Math.PI / 2;

  // Writes the world position into out[o .. o + 2].
  function point(out, u, v, o = 0) {
    const vc = v < -1 ? -1 : v > 1 ? 1 : v;
    const q = vc > domeStart ? (vc - domeStart) / (1 - domeStart) : 0;
    const dome = Math.sqrt(1 - q * q);

    const angle = u * HALF_PI;
    const s = Math.sin(angle);
    const c = Math.cos(angle);

    out[o] = widthAt(vc) * dome * s * (1 + boxiness * c * c) * scale;
    out[o + 1] = v * scale;
    out[o + 2] = (depthAt(vc) * dome * c - pivot) * scale;
    return out;
  }

  const pa = [0, 0, 0];
  const pb = [0, 0, 0];
  const pc = [0, 0, 0];
  const pd = [0, 0, 0];

  // Unit vector pointing out of the head at (u, v), into out[o .. o + 2].
  function normal(out, u, v, o = 0) {
    const e = 1e-3;
    const vc = Math.min(Math.max(v, -1 + e), 0.98); // the crown itself has no slope
    point(pa, u - e, vc);
    point(pb, u + e, vc);
    point(pc, u, vc - e);
    point(pd, u, vc + e);
    const ux = pb[0] - pa[0], uy = pb[1] - pa[1], uz = pb[2] - pa[2];
    const vx = pd[0] - pc[0], vy = pd[1] - pc[1], vz = pd[2] - pc[2];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    out[o] = nx / len;
    out[o + 1] = ny / len;
    out[o + 2] = nz / len;
    return out;
  }

  return { point, normal, form, scale };
}

const built = buildHead();
export const headPoint = built.point;
export const headNormal = built.normal;