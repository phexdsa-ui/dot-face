// Expression plugin: owns the expression layer and blends it from one
// preset (or mix of presets) to the next.
//
// Commands (events it listens for):
//   expression:set   { name, intensity = 1, duration }
//   expression:mix   { weights: { name: weight, ... }, intensity = 1, duration }
//   expression:mood  { x, y, intensity = 1, duration }   point on the mood pad
//   expression:define { name, label, params }   adds (or replaces) a preset, such as
//                    a mood moulded in Dot sculpt; no pad point, so drift skips it
// Announcements (events it emits):
//   expression:change   { name, intensity, weights, from, to, distance, duration }
//                       fired before the blend starts; listeners may change `duration`
//   expression:settled  { name }
//
// Options: presets (default: presets.js), blend (seconds).

import { PRESETS } from './presets.js';

const ease = (t) => t * t * (3 - 2 * t);

export default {
  name: 'expression',
  layer: { priority: 10, mode: 'override' },

  init(ctx) {
    this.ctx = ctx;
    this.presets = ctx.options.presets ?? PRESETS;
    this.blendTime = ctx.options.blend ?? ctx.config.expression?.blend ?? 0.25;

    // Every parameter that any preset uses; the layer always writes all of them.
    const owned = new Set();
    for (const preset of Object.values(this.presets)) {
      for (const key of Object.keys(preset.params)) owned.add(key);
    }
    this.owned = [...owned];

    this.from = this.blank();
    this.to = this.blank();
    this.now = this.blank();
    this.t = 1;        // progress of the blend, 0..1
    this.duration = 0;
    this.current = { name: 'neutral', intensity: 1, weights: { neutral: 1 } };

    ctx.events.on('expression:set', (e = {}) => this.set(e.name, e.intensity, e));
    ctx.events.on('expression:mix', (e = {}) => this.mix(e.weights, e.intensity, e));
    ctx.events.on('expression:mood', (e = {}) => this.mood(e.x, e.y, e.intensity, e));
    ctx.events.on('expression:define', (e = {}) => this.define(e.name, e.params, e.label));
  },

  // A preset of one's own. Parameters no preset used yet join the layer.
  define(name, params = {}, label = name) {
    if (!name) return;
    if (this.presets === PRESETS) this.presets = { ...PRESETS }; // never the shared table
    this.presets[name] = { label, params: { ...params } };
    for (const key of Object.keys(params)) {
      if (this.owned.includes(key)) continue;
      this.owned.push(key);
      this.from[key] = this.to[key] = this.now[key] = 0;
    }
  },

  blank() {
    const values = {};
    for (const key of this.owned) values[key] = 0;
    return values;
  },

  // Blend to one preset.
  set(name, intensity = 1, options = {}) {
    if (!this.presets[name]) {
      console.warn(`[dotface] unknown expression "${name}"`);
      return false;
    }
    return this.mix({ [name]: 1 }, intensity, { ...options, name });
  },

  // Blend to a weighted mix of presets.
  mix(weights = {}, intensity = 1, options = {}) {
    const to = this.blank();
    let strongest = null;
    let most = 0;
    for (const [name, weight] of Object.entries(weights)) {
      const preset = this.presets[name];
      if (!preset || !weight) continue;
      for (const [key, value] of Object.entries(preset.params)) to[key] += value * weight * intensity;
      if (weight > most) {
        most = weight;
        strongest = name;
      }
    }

    // How different is the target from what is shown right now?
    // 1 means some parameter crosses its whole range.
    let distance = 0;
    for (const key of this.owned) {
      const def = this.ctx.layers.defs[key];
      const span = def && Number.isFinite(def.max - def.min) ? def.max - def.min : 1;
      distance = Math.max(distance, Math.abs(to[key] - this.now[key]) / span);
    }
    const name = options.name ?? strongest ?? 'neutral';
    this.current = { name, intensity, weights };
    if (distance < 1e-4) return false; // already there

    const detail = {
      name, intensity, weights, to, distance,
      from: { ...this.now },
      duration: options.duration ?? this.blendTime,
    };
    this.ctx.events.emit('expression:change', detail);

    this.from = detail.from;
    this.to = to;
    this.duration = Math.max(0, detail.duration);
    this.t = this.duration > 0 ? 0 : 1;
    if (this.t === 1) this.finish();
    return true;
  },

  // Blend to a point on the mood pad: x is unpleasant (-1) to pleasant (1),
  // y is calm (-1) to excited (1). Nearby presets are mixed by distance.
  mood(x = 0, y = 0, intensity = 1, options = {}) {
    const weights = {};
    let total = 0;
    let nearest = null;
    let best = Infinity;
    for (const [name, preset] of Object.entries(this.presets)) {
      if (!preset.mood) continue;
      const d2 = (x - preset.mood[0]) ** 2 + (y - preset.mood[1]) ** 2;
      const weight = 1 / (d2 * d2 + 1e-6);
      weights[name] = weight;
      total += weight;
      if (d2 < best) {
        best = d2;
        nearest = name;
      }
    }
    for (const name of Object.keys(weights)) weights[name] /= total;
    return this.mix(weights, intensity, { ...options, name: nearest });
  },

  finish() {
    for (const key of this.owned) this.now[key] = this.to[key];
    this.ctx.events.emit('expression:settled', { name: this.current.name });
  },

  update(dt) {
    if (this.t >= 1) return;
    this.t = Math.min(1, this.t + dt / this.duration);
    if (this.t >= 1) {
      this.finish();
      return;
    }
    const k = ease(this.t);
    for (const key of this.owned) {
      this.now[key] = this.from[key] + (this.to[key] - this.from[key]) * k;
    }
  },

  // Writes the expression layer.
  params(out) {
    for (const key of this.owned) out[key] = this.now[key];
  },
};