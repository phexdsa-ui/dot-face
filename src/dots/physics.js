// Moves the dots: a damped spring towards home, a slight shimmer, free
// flight for released or leaving dots, and forces added by plugins.

import { REGION_ID, REGION_COUNT } from '../face/regions.js';
import { STATE } from './store.js';

export function createPhysics({ dots, config, rng }) {
  const cfg = config.physics;
  const N = dots.capacity;
  const { position: pos, velocity: vel, home, force, boost, delay, state, region } = dots;

  // Home positions of the previous frame, to see how far each one moved.
  const lastHome = new Float32Array(N * 3);

  // Share of home movement passed straight through, per region.
  // Plugins may change these values at any time.
  const follow = new Float32Array(REGION_COUNT).fill(cfg.follow ?? 0.35);
  follow[REGION_ID.mouth] = cfg.followMouth ?? 0.85;
  follow[REGION_ID.jaw] = cfg.followMouth ?? 0.85;

  // Small private random generator for the shimmer (fast, and it keeps the
  // main random stream untouched).
  let s = ((rng.next() * 4294967296) >>> 0) || 1;

  function step(dt) {
    if (dt <= 0) return;

    const steps = Math.max(1, Math.ceil(dt / (cfg.maxStep ?? 0.02)));
    const h = dt / steps;
    const k = cfg.stiffness;
    const damp = Math.exp(-cfg.damping * h);
    const drag = Math.exp(-(cfg.drag ?? 1.5) * h);
    const relax = Math.exp(-h / (cfg.boostDecay ?? 0.5));
    const jitter = cfg.noise * Math.sqrt(h) * 1.7320508; // evens out over step sizes

    // 1. Follow: anchored dots take part of the home movement directly.
    for (let i = 0, o = 0; i < N; i++, o += 3) {
      const st = state[i];
      if ((st === STATE.HOLDING || st === STATE.ARRIVING) && delay[i] <= 0) {
        const f = follow[region[i]];
        pos[o] += f * (home[o] - lastHome[o]);
        pos[o + 1] += f * (home[o + 1] - lastHome[o + 1]);
        pos[o + 2] += f * (home[o + 2] - lastHome[o + 2]);
      }
    }
    lastHome.set(home);

    // 2. Integrate, in one or more equal steps.
    for (let n = 0; n < steps; n++) {
      for (let i = 0, o = 0; i < N; i++, o += 3) {
        const st = state[i];
        if (st < STATE.ARRIVING) continue; // unborn or fresh

        let vx = vel[o] + force[o] * h;
        let vy = vel[o + 1] + force[o + 1] * h;
        let vz = vel[o + 2] + force[o + 2] * h;

        if (st === STATE.LEAVING || delay[i] > 0) {
          // Free flight: no spring, only drag.
          if (st !== STATE.LEAVING) delay[i] -= h;
          vx *= drag;
          vy *= drag;
          vz *= drag;
        } else {
          // Spring towards home.
          const kb = k * boost[i] * h;
          vx += (home[o] - pos[o]) * kb;
          vy += (home[o + 1] - pos[o + 1]) * kb;
          vz += (home[o + 2] - pos[o + 2]) * kb;

          // Shimmer: three random nudges between -1 and 1.
          s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
          vx += ((s >>> 0) / 2147483648 - 1) * jitter;
          s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
          vy += ((s >>> 0) / 2147483648 - 1) * jitter;
          s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
          vz += ((s >>> 0) / 2147483648 - 1) * jitter;

          vx *= damp;
          vy *= damp;
          vz *= damp;

          // A boosted spring relaxes back to normal.
          if (boost[i] !== 1) {
            const b = 1 + (boost[i] - 1) * relax;
            boost[i] = Math.abs(b - 1) < 1e-3 ? 1 : b;
          }
        }

        const x = pos[o] + vx * h;
        const y = pos[o + 1] + vy * h;
        const z = pos[o + 2] + vz * h;

        if (x !== x || y !== y || z !== z) {
          // Not a number: put the dot back on its home position.
          pos[o] = home[o]; pos[o + 1] = home[o + 1]; pos[o + 2] = home[o + 2];
          vel[o] = 0; vel[o + 1] = 0; vel[o + 2] = 0;
        } else {
          pos[o] = x; pos[o + 1] = y; pos[o + 2] = z;
          vel[o] = vx; vel[o + 1] = vy; vel[o + 2] = vz;
        }
      }
    }

    force.fill(0); // forces last one frame
  }

  // Call after a dot's home has jumped (new place on the face), so the
  // jump is not mistaken for movement to follow.
  function sync(i) {
    const o = i * 3;
    lastHome[o] = home[o];
    lastHome[o + 1] = home[o + 1];
    lastHome[o + 2] = home[o + 2];
  }

  function syncAll() {
    lastHome.set(home);
  }

  return { step, sync, syncAll, follow };
}