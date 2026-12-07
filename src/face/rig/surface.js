// The neutral face surface: smooth head plus relief.
//
// place(out, u, v, h) puts a point at map position (u, v), lifted by h head
// units along the head's normal. The height is passed in, not looked up, so
// that a deformer can later slide a dot across the map while the dot keeps
// the height of the feature it belongs to (a lip stays a lip).
// neutral(out, u, v) is the same with the relief's own height.

import { buildHead } from './head.js';
import { buildRelief } from './relief.js';

export function buildSurface(head = buildHead(), relief = buildRelief()) {
  const n = [0, 0, 0];

  function place(out, u, v, h, o = 0) {
    head.point(out, u, v, o);
    if (h !== 0) {
      head.normal(n, u, v);
      const k = h * head.scale;
      out[o] += n[0] * k;
      out[o + 1] += n[1] * k;
      out[o + 2] += n[2] * k;
    }
    return out;
  }

  function neutral(out, u, v, o = 0) {
    return place(out, u, v, relief.height(u, v), o);
  }

  return {
    place,
    neutral,
    height: relief.height,
    normal: head.normal, // normal of the smooth head, good enough for dots
    scale: head.scale,
  };
}

export const SURFACE = buildSurface();