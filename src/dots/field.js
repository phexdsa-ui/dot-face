// The dot field: owns every dot and advances all of them each frame.
// The returned object is what gets provided to the core as `dots`.
//
// Per-dot data:  see store.js
// For plugins:   setPerson, person, setFace, face, setScheme, scheme, schemes, kick, release,
//                burst, retire, wipe, regionShift, regionTravel, resetTravel,
//                stats, sampler.bias, physics.follow
//
// Colour schemes (config.render.schemes) say what colour a dot has:
//   setScheme(name)  recolours every living dot at once and sets flightWhite
//                    for the renderer; false for an unknown name, or for
//                    'person' without a person
//   scheme           the current name, 'blue' at first
//   schemes()        the names available now, in config order
// setPerson(person) chooses the person scheme; clearing the person while it
// is chosen goes back to blue. The person's shape stays in the rig whatever
// the scheme.
// setPalette(colours | null): a few [r, g, b] colours spread over the dots,
// one per dot (game mode's ghost at its spot); null goes back to the scheme.
// setFace(offset | null) sets the shape of the face without a person (a
// built-in face, face/faces.js); a person's own shape goes over it while one
// is set. Null is the neutral face.
// rebind(near?) binds living dots again to the rig's current offset, in place
// (no respawn): for a shape that changes while you watch (Dot sculpt). near
// { points: [[u, v], ...], reach, aspect = 1 (u's weight) } limits it to dots within reach of those
// face-map points (an offset changes nothing farther away); from, to: only
// those slots, to spread the work over frames.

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
  let face = null; // the built-in face's offset, used while no person is set
  const SCHEMES = config.render.schemes;
  let scheme = 'blue';
  dots.flightWhite = SCHEMES[scheme].flight;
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
    paint(i);
  }

  // Writes slot i's colour in the current scheme, from its stored place.
  function paint(i) {
    const fixed = SCHEMES[scheme].color;
    if (palette) {
      const c = palette[((Math.imul(i + 1, 2654435761) >>> 7) & 0xffff) % palette.length];
      rgb[0] = c[0]; rgb[1] = c[1]; rgb[2] = c[2];
    } else if (fixed) {
      rgb[0] = fixed[0]; rgb[1] = fixed[1]; rgb[2] = fixed[2];
    } else {
      neutralUV(uv, dots.feature[i], dots.a[i], dots.b[i]);
      person.colorAt(rgb, uv[0], uv[1], dots.feature[i]);
    }
    for (let k = 0; k < 3; k++) {
      dots.color[i * 3 + k] = Math.round(Math.min(1, Math.max(0, rgb[k])) * 255);
    }
    dots.colorDirty = true;
  }

  // A scheme without a colour of its own needs a person.
  const schemes = () => Object.keys(SCHEMES).filter((name) => SCHEMES[name].color || person);

  function useScheme(name) {
    scheme = name;
    dots.flightWhite = SCHEMES[name].flight;
  }

  let palette = null;
  function setPalette(colours) {
    palette = Array.isArray(colours) && colours.length ? colours : null;
    for (let i = 0; i < N; i++) if (dots.state[i] !== STATE.UNBORN) paint(i);
    dots.colorDirty = true;
  }

  function setScheme(name) {
    if (!schemes().includes(name)) return false;
    useScheme(name);
    for (let i = 0; i < N; i++) if (dots.state[i] !== STATE.UNBORN) paint(i);
    dots.colorDirty = true;
    return true;
  }

  // Each part gets its own random stream; the main one only decides places.
  const physics = createPhysics({ dots, config, rng: rng.fork('physics') });
  const lifecycle = createLifecycle({
    dots, config, rig, assign, physics, stats, rng: rng.fork('life'),
  });
  const look = createLook({ dots, config, stats });
  const actions = createActions({ dots, config, rig, lifecycle, rng: rng.fork('actions') });

  // Dots take the new colours as they respawn; wipe makes that happen.
  function setPerson(next) {
    if ((next ?? null) === person) return; // the same person again: keep the face as it is
    person = next ?? null;
    if (person) useScheme('person');
    else if (scheme === 'person') useScheme('blue');
    rig.setOffset(person?.offset ?? face);
    actions.wipe();
  }

  function setFace(offset) {
    if ((offset ?? null) === face) return;
    face = offset ?? null;
    if (person) return; // the person's shape stays; this one waits under it
    rig.setOffset(face);
    actions.wipe();
  }

  function rebind(near = null, from = 0, to = N) {
    const pts = near?.points ?? [];
    const r2 = (near?.reach ?? 0) ** 2;
    const k = near?.aspect ?? 1;
    for (let i = from; i < Math.min(to, N); i++) {
      if (dots.state[i] === STATE.UNBORN) continue;
      if (near) {
        neutralUV(uv, dots.feature[i], dots.a[i], dots.b[i]);
        let close = false;
        for (const [u, v] of pts) if (((uv[0] - u) * k) ** 2 + (uv[1] - v) ** 2 < r2) { close = true; break; }
        if (!close) continue;
      }
      rig.bind(dots.record, i * SIZE, dots.feature[i], dots.a[i], dots.b[i]);
    }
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

  for (let i = 0; i < N; i++) paint(i);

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
  Object.defineProperty(dots, 'face', { get: () => face, enumerable: true });
  Object.defineProperty(dots, 'scheme', { get: () => scheme, enumerable: true });

  return Object.assign(dots, {
    STATE, rig, sampler: pick, physics, lifecycle, look, stats, step, system,
    kick: actions.kick,
    release: actions.release,
    burst: actions.burst,
    retire: actions.retire,
    wipe: actions.wipe,
    setPerson,
    setFace,
    rebind,
    setScheme,
    setPalette,
    schemes,
    regionShift: actions.regionShift,
    regionTravel: actions.regionTravel,
    resetTravel: actions.resetTravel,
  });
}