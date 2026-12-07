// Parameter layers. Each source (expression, voice, blink ...) writes into its
// own layer; resolve() merges them into one set of face parameters per frame.

const MODES = {
  override: (base, v, w) => base + (v - base) * w,
  add:      (base, v, w) => base + v * w,
  multiply: (base, v, w) => base * (1 + (v - 1) * w),
};

export function createLayers(schema) {
  const defs = Object.create(null); // name -> { default, min, max }
  const values = {};                // resolved output, stable reference
  const list = [];                  // layers, sorted by priority (low first)
  const warned = new Set();

  // schema: { jawOpen: { default: 0, min: 0, max: 1 }, smile: 0, ... }
  function define(more) {
    for (const [name, d] of Object.entries(more ?? {})) {
      const def = typeof d === 'number' ? { default: d } : d;
      defs[name] = {
        default: def.default ?? 0,
        min: def.min ?? -Infinity,
        max: def.max ?? Infinity,
      };
      values[name] = defs[name].default;
    }
  }

  function get(name) {
    return list.find((l) => l.name === name) ?? null;
  }

  // Priority is fixed at creation. Higher priority is applied later.
  function add(name, { priority = 0, mode = 'override', weight = 1 } = {}) {
    if (!MODES[mode]) throw new Error(`[dotface] unknown layer mode "${mode}"`);
    if (get(name)) throw new Error(`[dotface] layer "${name}" already exists`);

    const layer = {
      name,
      priority,
      mode,
      weight,          // 0..1, may be animated
      enabled: true,
      values: {},      // param -> value; persists until released
      set(param, value) { layer.values[param] = value; return layer; },
      assign(obj) { Object.assign(layer.values, obj); return layer; },
      release(param) { delete layer.values[param]; return layer; },
      clear() { for (const k in layer.values) delete layer.values[k]; return layer; },
    };

    list.push(layer);
    list.sort((a, b) => a.priority - b.priority); // stable: ties keep insertion order
    return layer;
  }

  function remove(name) {
    const i = list.findIndex((l) => l.name === name);
    if (i < 0) return false;
    list.splice(i, 1);
    return true;
  }

  function resolve() {
    for (const name in defs) values[name] = defs[name].default;

    for (const layer of list) {
      if (!layer.enabled || layer.weight <= 0) continue;
      const blend = MODES[layer.mode] ?? MODES.override;
      const src = layer.values;
      for (const name in src) {
        if (!(name in defs)) {
          if (!warned.has(name)) {
            warned.add(name);
            console.warn(`[dotface] layer "${layer.name}" wrote unknown parameter "${name}"`);
          }
          continue;
        }
        const v = src[name];
        if (Number.isFinite(v)) values[name] = blend(values[name], v, layer.weight);
      }
    }

    for (const name in defs) {
      const d = defs[name];
      const v = values[name];
      values[name] = v < d.min ? d.min : v > d.max ? d.max : v;
    }
    return values;
  }

  define(schema);

  return { define, add, get, remove, resolve, values, defs };
}