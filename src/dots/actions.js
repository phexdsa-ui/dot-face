// What plugins may do to dots, and what they may read about them.

import { REGION_COUNT } from '../face/regions.js';
import { STATE } from './store.js';

export function createActions({ dots, config, rng, rig, lifecycle }) {
  const cfg = config.dots;
  const N = dots.capacity;
  const SIZE = rig.recordSize;
  const NORMAL = rig.RECORD.NORMAL;
  const { state, age, life, region, record, home, velocity: vel, boost, delay } = dots;

  const dir = [0, 0, 0];
  const isLive = (i) => state[i] === STATE.HOLDING || state[i] === STATE.ARRIVING;

  // ---------- single dots ----------

  // Adds velocity to a dot. Returns false if the dot is not on the face.
  function kick(i, x, y, z) {
    if (!isLive(i)) return false;
    const o = i * 3;
    vel[o] += x;
    vel[o + 1] += y;
    vel[o + 2] += z;
    return true;
  }

  // Lets a dot go: for `wait` seconds it flies free, then its spring pulls
  // it home `stiff` times harder than normal. `impulse` is the speed of a
  // random push, biased away from the surface.
  function release(i, wait = 0, stiff = 1, impulse = 0) {
    if (!isLive(i)) return false;
    if (wait > delay[i]) delay[i] = wait;
    if (stiff > boost[i]) boost[i] = stiff;
    if (impulse > 0) {
      const o = i * 3;
      const r = i * SIZE + NORMAL;
      const speed = impulse * rng.range(0.5, 1);
      rng.unitVec(dir);
      vel[o] += (dir[0] + record[r] * 0.6) * speed;
      vel[o + 1] += (dir[1] + record[r + 1] * 0.6) * speed;
      vel[o + 2] += (dir[2] + record[r + 2] * 0.6) * speed;
    }
    return true;
  }

  // ---------- many dots ----------

  // Releases a random share of the dots, each with its own delay and boost.
  // byRegion (optional) holds one factor per region on the share.
  // Returns how many dots were released.
  function burst({
    share = 0.5,
    delay: waitRange = [0, 0.15],
    boost: stiffRange = [1.5, 4],
    impulse = 0.35,
    byRegion = null,
  } = {}) {
    let released = 0;
    for (let i = 0; i < N; i++) {
      const p = byRegion ? share * byRegion[region[i]] : share;
      if (p <= 0 || rng.next() >= p) continue;
      if (release(i, rng.range(waitRange), rng.range(stiffRange), impulse)) released++;
    }
    return released;
  }

  // Makes every dot leave within `stagger` seconds, keeps the face dark for
  // `pause` seconds, then lets it rebuild.
  let hold = 0;
  function wipe({ pause = 0.4, stagger = 0.25 } = {}) {
    for (let i = 0; i < N; i++) {
      if (state[i] === STATE.HOLDING) life[i] = age[i] + rng.next() * stagger;
      else if (state[i] === STATE.ARRIVING) lifecycle.retire(i);
    }
    hold = stagger + cfg.leave + pause;
  }

  // Called once per frame by the field. Returns whether dots may respawn.
  function tick(dt) {
    if (hold <= 0) return true;
    hold -= dt;
    return false;
  }

  // ---------- readings ----------

  const regionShift = new Float32Array(REGION_COUNT);   // last frame
  const regionTravel = new Float32Array(REGION_COUNT);  // summed since resetTravel()
  const prevHome = new Float32Array(N * 3);
  const sums = new Float64Array(REGION_COUNT);
  const counts = new Int32Array(REGION_COUNT);

  // Called once per frame by the field, right after the rig has placed the
  // home positions. Dots that just changed place are not counted.
  function measure() {
    sums.fill(0);
    counts.fill(0);
    for (let i = 0, o = 0; i < N; i++, o += 3) {
      if (!isLive(i)) continue;
      const dx = home[o] - prevHome[o];
      const dy = home[o + 1] - prevHome[o + 1];
      const dz = home[o + 2] - prevHome[o + 2];
      sums[region[i]] += Math.sqrt(dx * dx + dy * dy + dz * dz);
      counts[region[i]]++;
    }
    for (let r = 0; r < REGION_COUNT; r++) {
      regionShift[r] = counts[r] ? sums[r] / counts[r] : 0;
      regionTravel[r] += regionShift[r];
    }
    prevHome.set(home);
  }

  function resetTravel() {
    regionTravel.fill(0);
  }

  return {
    kick, release, burst, wipe, retire: lifecycle.retire,
    regionShift, regionTravel, resetTravel,
    tick, measure,
  };
}