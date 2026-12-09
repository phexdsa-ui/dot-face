// Frame loop, plugin registry and shared context.
// Imports only its siblings; everything else arrives via provide() and use().

import { createEvents } from './events.js';
import { createRng } from './rng.js';
import { createLayers } from './layers.js';

const PHASES = ['update', 'params', 'forces', 'simulate', 'render', 'afterRender'];
const RESERVED = new Set(['config', 'events', 'rng', 'layers', 'time', 'params', 'options', 'layer']);

const raf = globalThis.requestAnimationFrame
  ? globalThis.requestAnimationFrame.bind(globalThis)
  : (fn) => setTimeout(() => fn(performance.now()), 16);
const caf = globalThis.cancelAnimationFrame
  ? globalThis.cancelAnimationFrame.bind(globalThis)
  : clearTimeout;

// Tracks a plugin's subscriptions so they can be removed with the plugin.
function scopeEvents(events, stops) {
  return {
    on(type, fn) { const stop = events.on(type, fn); stops.push(stop); return stop; },
    once(type, fn) { const stop = events.once(type, fn); stops.push(stop); return stop; },
    off: events.off,
    emit: events.emit,
  };
}

export function createCore({ config = {}, seed, schema } = {}) {
  const events = createEvents();
  const rng = createRng(seed ?? config.seed);
  const layers = createLayers(schema);
  const time = { now: 0, dt: 0, frame: 0 };

  // Shared context. Services (rig, dots, renderer ...) are added via provide().
  const ctx = { config, events, rng, layers, time, params: layers.values };

  const entries = []; // registered plugins, in registration order
  let hooks = {};     // phase -> entries that implement it
  let running = false;
  let handle = 0;
  let last = 0;
  let prof = null;    // profiler (src/core/profiler.js) while monitoring, else null
  const clock = () => performance.now();

  function rebuild() {
    hooks = {};
    for (const phase of PHASES) {
      hooks[phase] = entries.filter((e) => e.enabled && typeof e.plugin[phase] === 'function');
    }
  }

  function find(name) {
    return entries.find((e) => e.name === name) ?? null;
  }

  function cleanup(entry, callDispose) {
    if (callDispose) {
      try {
        entry.plugin.dispose?.();
      } catch (err) {
        console.error(`[dotface] plugin "${entry.name}" failed in dispose()`, err);
      }
    }
    for (const stop of entry.stops) stop();
    entry.stops.length = 0;
    if (entry.layer) layers.remove(entry.name);
  }

  // def: a plugin object, or a factory (options) => plugin object.
  function use(def, options = {}) {
    if (!def) throw new Error('[dotface] use() needs a plugin');
    const plugin = typeof def === 'function' ? def(options) : Object.create(def);
    const name = plugin?.name;
    if (!name) throw new Error('[dotface] plugin needs a name');
    if (find(name)) throw new Error(`[dotface] plugin "${name}" is already registered`);

    const stops = [];
    const layer =
      typeof plugin.params === 'function' || plugin.layer
        ? layers.add(name, plugin.layer)
        : null;

    // Per-plugin context: inherits services, adds scoped extras.
    const pctx = Object.create(ctx);
    pctx.options = options;
    pctx.events = scopeEvents(events, stops);
    pctx.rng = rng.fork(name);
    pctx.layer = layer;

    const entry = { name, plugin, ctx: pctx, layer, stops, enabled: true };
    try {
      plugin.init?.(pctx);
    } catch (err) {
      cleanup(entry, false);
      throw err;
    }

    entries.push(entry);
    rebuild();
    events.emit('plugin:added', { name });
    return api;
  }

  function remove(name) {
    const i = entries.findIndex((e) => e.name === name);
    if (i < 0) return false;
    const [entry] = entries.splice(i, 1);
    rebuild();
    cleanup(entry, true);
    events.emit('plugin:removed', { name });
    return true;
  }

  function enable(name, on = true) {
    const entry = find(name);
    if (!entry) return false;
    entry.enabled = on;
    if (entry.layer) entry.layer.enabled = on;
    rebuild();
    events.emit(on ? 'plugin:enabled' : 'plugin:disabled', { name });
    return true;
  }

  // A failing plugin is switched off, so it cannot stall the loop.
  function fail(entry, phase, err) {
    console.error(`[dotface] plugin "${entry.name}" failed in ${phase}() and was disabled`, err);
    entry.enabled = false;
    if (entry.layer) entry.layer.enabled = false;
    rebuild();
    events.emit('plugin:error', { name: entry.name, phase, error: err });
  }

  function run(phase, a, b) {
    const list = hooks[phase]; // local reference stays valid if rebuild() runs
    const p = prof;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (!e.enabled) continue;
      const t0 = p ? clock() : 0;
      try {
        if (phase === 'params') e.plugin.params(e.layer.values, a);
        else e.plugin[phase](a, b);
      } catch (err) {
        fail(e, phase, err);
      }
      if (p) p.plugin(e.name, phase, clock() - t0);
    }
  }

  // One frame. Call directly for tests or fixed-step recording.
  function tick(dt) {
    time.dt = dt;
    time.now += dt;
    time.frame++;

    const p = prof;
    if (p) {
      // Same steps, with the time of each phase (and of each plugin, in run()).
      let t = clock();
      p.begin(t);
      const lap = (name) => { const n = clock(); p.phase(name, n - t); t = n; };
      run('update', dt); lap('update');
      run('params', dt); lap('params');
      layers.resolve(); lap('layers');
      if (ctx.dots) run('forces', ctx.dots, dt);
      lap('forces');
      run('simulate', dt); lap('simulate');
      run('render', dt); lap('render');
      run('afterRender', dt); lap('afterRender');
      p.end(t);
      return;
    }
    run('update', dt);
    run('params', dt);
    layers.resolve();
    if (ctx.dots) run('forces', ctx.dots, dt);
    run('simulate', dt);
    run('render', dt);
    run('afterRender', dt);
  }

  // profile(profiler) times every phase and plugin of each frame;
  // profile(null) stops it. See src/core/profiler.js.
  function profile(p) {
    prof = p ?? null;
    return api;
  }

  function frame(t) {
    if (!running) return;
    handle = raf(frame);
    const loop = config.loop ?? {};
    let dt = (t - last) / 1000;
    last = t;
    // Clamp, so a background tab does not produce one giant step.
    dt = Math.min(Math.max(dt, 0), loop.maxDt ?? 0.05) * (loop.timeScale ?? 1);
    tick(dt);
  }

  function start() {
    if (running) return api;
    running = true;
    last = performance.now();
    handle = raf(frame);
    events.emit('core:start');
    return api;
  }

  function stop() {
    if (!running) return api;
    running = false;
    caf(handle);
    events.emit('core:stop');
    return api;
  }

  // Attach a service to the context, e.g. provide('dots', field).
  function provide(key, value) {
    if (RESERVED.has(key)) throw new Error(`[dotface] "${key}" is a reserved context key`);
    ctx[key] = value;
    return api;
  }

  function dispose() {
    stop();
    while (entries.length) remove(entries[entries.length - 1].name);
    events.emit('core:dispose');
    events.clear();
  }

  rebuild();

  const api = {
    ctx, events, layers, rng, time,
    use, remove, enable, provide,
    has: (name) => find(name) !== null,
    start, stop, tick, dispose, profile,
    get profiler() { return prof; },
    get running() { return running; },
  };
  return api;
}