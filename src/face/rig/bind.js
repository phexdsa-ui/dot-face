// Builds the record of one dot. Runs once per spawn, so it may be slow.
//
// A deformer is a function (dot, shift) for one slot. It describes where the
// dot goes when the slot is at full strength, on the flat face map:
//   shift.du, shift.dv   movement on the map
//   shift.dh             change in height, in head units
// It leaves shift untouched if the dot is not affected.
//
// dot = { feature, a, b, u, v, h, curve, weights }
//   u, v     neutral map position      h        neutral height
//   curve    the dot's curve record, or null for skin
//   weights  region weights at (u, v), indexed by region id

import { CURVE_BY_ID, neutralUV, regionWeights, REGION_COUNT } from '../regions.js';
import { SLOTS, SLOT_COUNT, RECORD } from './slots.js';

export function createBinder({ surface, deformers = {}, jaw = null, curvesById = CURVE_BY_ID }) {
  for (const name of Object.keys(deformers)) {
    if (!SLOTS.includes(name)) throw new Error(`[dotface] deformer for unknown slot "${name}"`);
  }
  const fns = SLOTS.map((name) => deformers[name] ?? null);

  const uv = [0, 0];
  const moved = [0, 0, 0];
  const shift = { du: 0, dv: 0, dh: 0 };
  const dot = {
    feature: 0, a: 0, b: 0, u: 0, v: 0, h: 0, curve: null,
    weights: new Float32Array(REGION_COUNT),
  };

  // Writes RECORD.SIZE floats into record, starting at offset.
  function bind(record, offset, feature, a, b) {
    neutralUV(uv, feature, a, b, curvesById);
    const u = uv[0];
    const v = uv[1];
    const h = surface.height(u, v);

    surface.place(record, u, v, h, offset + RECORD.NEUTRAL);
    surface.normal(record, u, v, offset + RECORD.NORMAL);
    const x0 = record[offset + RECORD.NEUTRAL];
    const y0 = record[offset + RECORD.NEUTRAL + 1];
    const z0 = record[offset + RECORD.NEUTRAL + 2];

    dot.feature = feature;
    dot.a = a;
    dot.b = b;
    dot.u = u;
    dot.v = v;
    dot.h = h;
    dot.curve = curvesById[feature] ?? null;
    regionWeights(dot.weights, u, v);

    record[offset + RECORD.JAW] = jaw ? jaw.weight(dot) : 0;

    // Every slot is written, because records are reused when a dot respawns.
    let mask = 0;
    for (let k = 0; k < SLOT_COUNT; k++) {
      const d = offset + RECORD.DELTAS + k * 3;
      shift.du = 0;
      shift.dv = 0;
      shift.dh = 0;
      if (fns[k]) fns[k](dot, shift);

      if (shift.du !== 0 || shift.dv !== 0 || shift.dh !== 0) {
        surface.place(moved, u + shift.du, v + shift.dv, h + shift.dh);
        record[d] = moved[0] - x0;
        record[d + 1] = moved[1] - y0;
        record[d + 2] = moved[2] - z0;
        mask |= 1 << k;
      } else {
        record[d] = 0;
        record[d + 1] = 0;
        record[d + 2] = 0;
      }
    }
    record[offset + RECORD.MASK] = mask;
  }

  return { bind, slotsInUse: fns.filter(Boolean).length };
}