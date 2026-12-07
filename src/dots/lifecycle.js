// The life of a dot: born, arriving, holding, leaving, born again.
//
// advance(dt) runs before the rig places the home positions, place() after:
// a newly assigned dot needs its home position before it can be put at its
// starting point.

import { REGION_ID } from '../face/regions.js';
import { STATE } from './store.js';

export function createLifecycle({ dots, config, rng, rig, assign, physics, stats }) {
  const cfg = config.dots;
  const N = dots.capacity;
  const SIZE = rig.recordSize;
  const NORMAL = rig.RECORD.NORMAL;
  const {
    state, age, life, region, record, home,
    position: pos, velocity: vel, boost, delay, fade, heat,
  } = dots;

  const fresh = new Int32Array(N); // dots assigned this frame, awaiting place()
  let freshCount = 0;
  let instant = false;             // next place() puts dots straight on the face
  let unborn = N;
  let allowance = 0;               // unborn dots that may be born by now
  let cursor = 0;                  // rotating start, so no slot is always last
  let budget = 0;
  let spawns = 0;

  const introRate = N / (cfg.introTime ?? 1.2);
  const renew = cfg.renew ?? 1;
  const leaveSpeed = cfg.spawnOffset / cfg.leave;
  const dir = [0, 0, 0];

  // Lets go of a holding dot: it drifts off along its normal, with some scatter.
  function retire(i) {
    if (state[i] !== STATE.HOLDING && state[i] !== STATE.ARRIVING) return;
    state[i] = STATE.LEAVING;
    age[i] = 0;
    const o = i * 3;
    const r = i * SIZE + NORMAL;
    rng.unitVec(dir);
    vel[o] += (record[r] + dir[0] * 0.5) * leaveSpeed;
    vel[o + 1] += (record[r + 1] + dir[1] * 0.5) * leaveSpeed;
    vel[o + 2] += (record[r + 2] + dir[2] * 0.5) * leaveSpeed;
  }

  function visit(i, dt) {
    switch (state[i]) {
      case STATE.UNBORN:
        if (allowance >= 1 && budget > 0) {
          allowance--;
          budget--;
          spawns++;
          unborn--;
          assign(i);
          state[i] = STATE.FRESH;
          fresh[freshCount++] = i;
        }
        break;

      case STATE.ARRIVING:
        age[i] += dt;
        if (age[i] >= cfg.arrive) {
          state[i] = STATE.HOLDING;
          age[i] = 0;
        }
        break;

      case STATE.HOLDING:
        age[i] += dt;
        if (age[i] >= life[i]) retire(i);
        break;

      case STATE.LEAVING:
        age[i] += dt;
        if (age[i] >= cfg.leave && budget >= 0) {
          // Gone. Come back at a new place if the budget allows a binding,
          // or at the old place, which needs none.
          const moveOn = renew >= 1 || rng.chance(renew);
          if (moveOn && budget <= 0) break; // wait, invisible, for a later frame
          if (moveOn) {
            budget--;
            spawns++;
            assign(i);
          }
          state[i] = STATE.FRESH;
          fresh[freshCount++] = i;
        }
        break;
    }
  }

  // Step 1 of a frame: ages, state changes, new assignments.
  function advance(dt, spawning = true) {
    budget = spawning ? cfg.maxSpawnsPerFrame : -1;
    spawns = 0;
    if (unborn > 0) allowance = Math.min(allowance + introRate * dt, unborn);

    cursor = (cursor + 997) % N;
    for (let i = cursor; i < N; i++) visit(i, dt);
    for (let i = 0; i < cursor; i++) visit(i, dt);

    stats.spawns = spawns;
    stats.unborn = unborn;
  }

  // Step 3 of a frame: put the dots assigned in step 1 at their starting points.
  function place() {
    for (let n = 0; n < freshCount; n++) {
      const i = fresh[n];
      const o = i * 3;
      const r = i * SIZE + NORMAL;

      const span = rng.range(cfg.life);
      life[i] = region[i] === REGION_ID.mouth ? span * cfg.mouthLifeScale : span;
      boost[i] = 1;
      delay[i] = 0;
      vel[o] = 0;
      vel[o + 1] = 0;
      vel[o + 2] = 0;

      if (instant) {
        // Already on the face, part-way through its life.
        pos[o] = home[o];
        pos[o + 1] = home[o + 1];
        pos[o + 2] = home[o + 2];
        state[i] = STATE.HOLDING;
        age[i] = rng.next() * life[i];
        fade[i] = 1;
        heat[i] = 0;
      } else {
        // Off the surface, along the normal, with some scatter.
        const off = cfg.spawnOffset * rng.range(0.6, 1.4);
        rng.unitVec(dir);
        pos[o] = home[o] + (record[r] + dir[0] * 0.5) * off;
        pos[o + 1] = home[o + 1] + (record[r + 1] + dir[1] * 0.5) * off;
        pos[o + 2] = home[o + 2] + (record[r + 2] + dir[2] * 0.5) * off;
        state[i] = STATE.ARRIVING;
        age[i] = 0;
        fade[i] = 0;
        heat[i] = 1;
      }
      physics.sync(i);
    }
    freshCount = 0;
    instant = false;
  }

  // Assigns every dot now; the next place() puts them all on the face.
  function fillInstant() {
    for (let i = 0; i < N; i++) {
      if (state[i] !== STATE.UNBORN) continue;
      assign(i);
      state[i] = STATE.FRESH;
      fresh[freshCount++] = i;
    }
    unborn = 0;
    instant = true;
  }

  return { advance, place, retire, fillInstant };
}