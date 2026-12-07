// Chooses the place for one new dot.
//
// spawn(rng, out) fills out = { feature, a, b, region }:
//   skin dot:   feature = SKIN, (a, b) = (u, v) on the face map
//   curve dot:  feature = curve id, a = t along the curve, b = s across it
//
// rng must offer next(), range(lo, hi), gauss(mean, sd) and chance(p);
// the generator from core/rng.js does.

import { SKIN, REGION_COUNT } from './names.js';
import { clamp, tAtArc } from './shapes.js';
import { CURVES, CURVE_BY_ID, curveAt } from './curves.js';
import { regionAt as defaultRegionAt } from './masks.js';
import { density as defaultDensity, DENSITY_BOUNDS } from './density.js';

const SKIN_TRIES = 64;
const BIAS_TRIES = 32;

// How far across the curve a dot lands, according to the curve's profile.
function offsetFor(curve, t, rng) {
  const w = curve.width;
  switch (curve.profile) {
    case 'band':
      return rng.range(-w, w) * (curve.taper ? curve.taper(t) : 1);
    case 'above':
      return Math.min(Math.abs(rng.gauss(0, w)), 2.5 * w);
    case 'below':
      return -Math.min(Math.abs(rng.gauss(0, w)), 2.5 * w);
    case 'disc':
      // Iris: most dots just inside the rim, the rest packed into the pupil.
      if (rng.chance(0.55)) return Math.min(Math.abs(rng.gauss(0, w * 0.1)), w * 0.3);
      return w * (1 - 0.4 * Math.sqrt(rng.next()));
    default: // 'line'
      return clamp(rng.gauss(0, w), -2.5 * w, 2.5 * w);
  }
}

export function createSampler({
  curveShare = 0.45,          // share of all dots that sit on curves
  curves = CURVES,
  density = defaultDensity,
  bounds = DENSITY_BOUNDS,
  regionAt = defaultRegionAt,
} = {}) {
  const share = clamp(curveShare, 0, 1);

  // Running totals of the curve shares, for picking a curve with one number.
  const cum = new Float32Array(curves.length);
  let total = 0;
  for (const c of curves) total += c.share;
  let acc = 0;
  curves.forEach((c, i) => {
    acc += c.share / total;
    cum[i] = acc;
  });

  // One factor per region; raise a value to draw new dots to that region.
  const bias = new Float32Array(REGION_COUNT).fill(1);

  function onCurve(rng, out, r) {
    let i = 0;
    while (i < curves.length - 1 && r >= cum[i]) i++;
    const curve = curves[i];
    const t = tAtArc(curve.arc, rng.next()); // even along the curve's length
    out.feature = curve.id;
    out.a = t;
    out.b = offsetFor(curve, t, rng);
    out.region = curve.region;
  }

  // Random positions are tried until one passes the density test. If none
  // does, the best one seen is used, so the call always finishes.
  function onSkin(rng, out) {
    let u = 0;
    let v = 0;
    let best = -1;
    for (let i = 0; i < SKIN_TRIES; i++) {
      const cu = rng.range(bounds.uMin, bounds.uMax);
      const cv = rng.range(bounds.vMin, bounds.vMax);
      const d = density(cu, cv);
      if (rng.next() < d) {
        u = cu;
        v = cv;
        break;
      }
      if (d > best) {
        best = d;
        u = cu;
        v = cv;
      }
    }
    out.feature = SKIN;
    out.a = u;
    out.b = v;
    out.region = regionAt(u, v);
  }

  function candidate(rng, out) {
    const r = rng.next();
    if (r < share) onCurve(rng, out, r / share);
    else onSkin(rng, out);
  }

  function spawn(rng, out) {
    let lo = Infinity;
    let hi = 0;
    for (let i = 0; i < REGION_COUNT; i++) {
      if (bias[i] < lo) lo = bias[i];
      if (bias[i] > hi) hi = bias[i];
    }
    if (hi <= 0 || lo === hi) {
      candidate(rng, out); // no bias in effect
      return out;
    }
    for (let i = 0; i < BIAS_TRIES; i++) {
      candidate(rng, out);
      if (rng.next() * hi < bias[out.region]) break;
    }
    return out;
  }

  return { spawn, bias, curveShare: share };
}

// Where a dot sits on the face map while the face is neutral.
export function neutralUV(out, feature, a, b, curvesById = CURVE_BY_ID) {
  if (feature === SKIN) {
    out[0] = a;
    out[1] = b;
    return out;
  }
  return curveAt(out, curvesById[feature], a, b);
}