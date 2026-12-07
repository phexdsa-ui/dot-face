// What the renderer sees of a dot: fade (visibility) and heat ("in flight").
// Heat comes from the distance to home, so a dot that is knocked away
// lights up without anyone having to say so.

import { STATE } from './store.js';

const DEAD_ZONE = 0.006; // the shimmer stays below this, so resting dots are cool
const SMOOTHING = 0.08;  // seconds

export function createLook({ dots, config, stats }) {
  const cfg = config.dots;
  const N = dots.capacity;
  const { state, age, fade, heat, position: pos, home } = dots;
  const reach = cfg.heatDistance ?? 0.06;

  function update(dt) {
    const blend = 1 - Math.exp(-dt / SMOOTHING);
    let flying = 0;

    for (let i = 0, o = 0; i < N; i++, o += 3) {
      const st = state[i];
      if (st < STATE.ARRIVING) { // unborn or fresh
        fade[i] = 0;
        continue;
      }
      if (st === STATE.ARRIVING) {
        fade[i] = Math.min(1, age[i] / cfg.arrive);
        flying++;
      } else if (st === STATE.LEAVING) {
        fade[i] = Math.max(0, 1 - age[i] / cfg.leave);
        flying++;
      } else {
        fade[i] = 1;
      }

      const dx = pos[o] - home[o];
      const dy = pos[o + 1] - home[o + 1];
      const dz = pos[o + 2] - home[o + 2];
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const target = d <= DEAD_ZONE ? 0 : Math.min(1, (d - DEAD_ZONE) / reach);
      heat[i] += (target - heat[i]) * blend;
    }

    stats.inFlight = flying / N;
  }

  return { update };
}