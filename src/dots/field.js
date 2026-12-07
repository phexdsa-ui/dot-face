// The dot field: owns every dot and advances all of them each frame.
// The returned object is what gets provided to the core as `dots`.
//
// Per-dot data:  see store.js
// For plugins:   setPerson, person, kick, release, burst, retire, wipe,
//                regionShift, regionTravel, resetTravel, stats,
//                sampler.bias, physics.follow

import { createSampler, neutralUV } from '../face/regions.js';
import { createStore, STATE } from './store.js';
import { createPhysics } from './physics.js';
import { createLifecycle } from './lifecycle.js';
import { createLook } from './look.js';
import { createActions } from './actions.js';

export function createField({ config, rig, rng, sampler } = {}) {
  if (!config?.dots || !rig || !rng) {
    throw new Error('[dotface] createField needs config, rig and rng');
  }
  const cfg = config.dots;
  const N = cfg.count;
  const SIZE = rig.recordSize;

  const dots = createStore(N, SIZE);
  const pick = sampler ?? createSampler({ curveShare: cfg.curveShare });
  const spot = { feature: 0, a: 0, b: 0, region: 0 };
  const uv = [0, 0];
  const rgb = [0, 0, 0];
  let person = null;
  const stats = { stepMs: 0, spawns: 0, unborn: N, inFlight: 0 };

  // Gives slot i a new place on the face and binds it to the rig.
  function assign(i) {
    pick.spawn(rng, spot);
    dots.feature[i] = spot.feature;
    dots.a[i] = spot.a;
    dots.b[i] = spot.b;
    dots.region[i] = spot.region;
    // Bind from the stored (32-bit) values, so the record matches the place
    // the dot keeps, to the last bit.
    rig.bind(dots.record, i * SIZE, dots.feature[i], dots.a[i], dots.b[i]);
    if (person) {
      neutralUV(uv, dots.feature[i], dots.a[i], dots.b[i]);
      person.colorAt(rgb, uv[0], uv[1], dots.feature[i]);
    } else {
      rgb[0] = config.render.color[0]; rgb[1] = config.render.color[1]; rgb[2] = config.render.color[2];
    }
    for (let k = 0; k < 3; k++) {
      dots.color[i * 3 + k] = Math.round(Math.min(1, Math.max(0, rgb[k])) * 255);
    }
    dots.colorDirty = true;
  }

  // Each part gets its own random stream; the main one only decides places.
  const physics = createPhysics({ dots, config, rng: rng.fork('physics') });
  const lifecycle = createLifecycle({
    dots, config, rig, assign, physics, stats, rng: rng.fork('life'),
  });
  const look = createLook({ dots, config, stats });
  const actions = createActions({ dots, config, rig, lifecycle, rng: rng.fork('actions') });

  // Dots take the person's colours as they respawn; wipe makes that happen.
  function setPerson(next) {
    if ((next ?? null) === person) return; // the same person again: keep the face as it is
    person = next ?? null;
    rig.setOffset(person?.offset ?? null);
    actions.wipe();
  }

  // One frame.
  function step(dt, params) {
    const start = performance.now();

    lifecycle.advance(dt, actions.tick(dt));    // 1. ages, leaving, new places
    rig.pose(params);                           // 2. where every dot should be
    rig.placeAll(dots.home, dots.record, N);
    actions.measure();                          //    how far each region moved
    lifecycle.place();                          // 3. starting points for new dots
    physics.step(dt);                           // 4. move
    look.update(dt);                            // 5. fade and heat

    stats.stepMs += (performance.now() - start - stats.stepMs) * 0.05;
  }

  const seedRng = rng.fork('seed');
  for (let i = 0; i < N; i++) dots.seed[i] = seedRng.next();

  for (let i = 0; i < N; i++) {
    for (let k = 0; k < 3; k++) dots.color[i * 3 + k] = Math.round(config.render.color[k] * 255);
  }

  if (cfg.intro === 'instant') lifecycle.fillInstant();

  // Register with core.use(dots.system) to run in the simulate phase.
  const system = {
    name: 'dots',
    init(ctx) {
      this.ctx = ctx;
    },
    simulate(dt) {
      step(dt, this.ctx.params);
    },
  };

  // Object.assign would copy a getter's value, so define it by hand.
  Object.defineProperty(dots, 'person', { get: () => person, enumerable: true });

  return Object.assign(dots, {
    STATE, rig, sampler: pick, physics, lifecycle, look, stats, step, system,
    kick: actions.kick,
    release: actions.release,
    burst: actions.burst,
    retire: actions.retire,
    wipe: actions.wipe,
    setPerson,
    regionShift: actions.regionShift,
    regionTravel: actions.regionTravel,
    resetTravel: actions.resetTravel,
  });
}