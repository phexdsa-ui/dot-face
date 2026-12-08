// Bakes one camera picture into a colour map over the face map.
//
// bakeColors(image, { toPicture, residual, size, base, maxGain, skinQuantile, skinWeight, surface })
//   -> colorAt(out, u, v, feature)
//   image:     { width, height, data } as an ImageData (RGBA bytes).
//   toPicture: from fitAnchors, world point -> picture pixels.
//   residual:  (out, u, v) the person's offset in head units, or null.
//   size:      cells per side. The map covers u -1.15..1.15, v -1..1.
//   base:      the built-in dot colour [r, g, b].
//   maxGain:      the largest skin gain (config.person.maxGain, default 4).
//   skinQuantile: which share of the skin is darker than the reference
//                 (config.person.skinQuantile, default 0.7).
//   skinWeight:   (u, v) how much a seen cell counts; default: the skin
//                 density of the face map, which fades at the hairline and
//                 the sides.
// colorAt writes r, g, b in 0..1 into out.
//   Skin: the picture's colour times one gain for the whole face. The gain
//   brings the skinQuantile quantile of the luminance, weighted by
//   skinWeight, to the luminance of base, at most maxGain. Skin is the
//   bright part of a face; beard, hair, brows, glasses and shadow are
//   darker, so the reference stays on skin while skin is more than about
//   a third of the weight. As the reference is the brighter skin, the
//   typical skin of an evenly lit, clean shaven face lands a little below
//   the built-in brightness. Where the largest channel would pass 1, the
//   colour is divided by it: the hue stays.
//   Other features: tint only. Scaled to the luminance of base; where that
//   would pass 1, the colour is blended towards white instead. A colour too
//   dark for a tint (luminance under 0.02) becomes base.
// Cells outside the picture or facing away take the nearest seen cell.
// colorAt.saved = { size, gain, map } is all it needs: colorsFrom(saved, base)
// makes the same colorAt again (a person kept between visits, person.js).

import { SURFACE } from '../rig/surface.js';
import { SKIN, density } from '../regions.js';

const U_MAX = 1.15, V_MAX = 1;
const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

// The luminance below which the share q of the weight lies.
function weightedQuantile(lums, weights, q) {
  const order = [...lums.keys()].sort((a, b) => lums[a] - lums[b]);
  let total = 0;
  for (const w of weights) total += w;
  let acc = 0;
  for (const k of order) {
    acc += weights[k];
    if (acc >= total * q) return lums[k];
  }
  return 0;
}

export function bakeColors(image, {
  toPicture, residual = null, size, base, maxGain = 4, skinQuantile = 0.7, skinWeight = density, surface = SURFACE,
}) {
  const { width, height, data } = image;
  const map = new Float32Array(size * size * 3);
  const seen = new Uint8Array(size * size);
  const p = [0, 0, 0], n = [0, 0, 0], r = [0, 0, 0], px = [0, 0];
  const uOf = (i) => -U_MAX + ((i + 0.5) / size) * 2 * U_MAX;
  const vOf = (j) => -V_MAX + ((j + 0.5) / size) * 2 * V_MAX;

  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const u = uOf(i), v = vOf(j);
      surface.neutral(p, u, v);
      if (residual) {
        residual(r, u, v);
        for (let k = 0; k < 3; k++) p[k] += r[k] * surface.scale;
      }
      surface.normal(n, u, v);
      toPicture(px, p[0], p[1], p[2]);
      const x = Math.round(px[0]), y = Math.round(px[1]);
      if (!(n[2] > 0) || !(x >= 0 && x < width && y >= 0 && y < height)) continue;
      const c = j * size + i, o = (y * width + x) * 4;
      map[c * 3] = data[o] / 255; map[c * 3 + 1] = data[o + 1] / 255; map[c * 3 + 2] = data[o + 2] / 255;
      seen[c] = 1;
    }
  }

  // The gain, from the face skin among the seen cells.
  const lums = [], weights = [];
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const c = j * size + i, w = skinWeight(uOf(i), vOf(j));
      if (seen[c] && w > 0) { lums.push(lum(map[c * 3], map[c * 3 + 1], map[c * 3 + 2])); weights.push(w); }
    }
  }
  const gain = lums.length
    ? Math.min(maxGain, lum(base[0], base[1], base[2]) / Math.max(weightedQuantile(lums, weights, skinQuantile), 1e-6)) : 1;

  // Spread the seen cells outwards, ring by ring, so every cell has a colour.
  let count = 0;
  for (let c = 0; c < size * size; c++) count += seen[c];
  if (count === 0) { for (let c = 0; c < size * size; c++) map.set(base, c * 3); seen.fill(1); count = size * size; }
  for (let left = size * size - count; left > 0;) {
    const grown = [];
    for (let j = 0; j < size; j++) {
      for (let i = 0; i < size; i++) {
        const c = j * size + i;
        if (seen[c]) continue;
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const a = i + di, b = j + dj;
          if (a < 0 || b < 0 || a >= size || b >= size || !seen[b * size + a]) continue;
          map.copyWithin(c * 3, (b * size + a) * 3, (b * size + a) * 3 + 3);
          grown.push(c);
          break;
        }
      }
    }
    for (const c of grown) seen[c] = 1;
    left -= grown.length;
  }

  return colorsFrom({ size, gain, map }, base);
}

// The colorAt of a baked map (bakeColors' colorAt.saved).
export function colorsFrom({ size, gain, map }, base) {
  const lb = lum(base[0], base[1], base[2]);
  const colorAt = function colorAt(out, u, v, feature = SKIN) {
    const i = Math.min(size - 1, Math.max(0, Math.floor((u + U_MAX) / (2 * U_MAX) * size)));
    const j = Math.min(size - 1, Math.max(0, Math.floor((v + V_MAX) / (2 * V_MAX) * size)));
    const o = (j * size + i) * 3;
    const cr = map[o], cg = map[o + 1], cb = map[o + 2];
    if (feature === SKIN) {
      const k = gain / Math.max(1, Math.max(cr, cg, cb) * gain);
      out[0] = cr * k; out[1] = cg * k; out[2] = cb * k;
      return out;
    }
    const l = lum(cr, cg, cb);
    if (l < 0.02) { out[0] = base[0]; out[1] = base[1]; out[2] = base[2]; return out; }
    const s = lb / l, m = Math.max(cr, cg, cb) * s;
    let t = 0, k = s;
    if (m > 1) { k = s / m; t = (lb - lb / m) / (1 - lb / m); } // largest channel 1, then towards white
    out[0] = cr * k * (1 - t) + t; out[1] = cg * k * (1 - t) + t; out[2] = cb * k * (1 - t) + t;
    return out;
  };
  colorAt.saved = { size, gain, map };
  return colorAt;
}
