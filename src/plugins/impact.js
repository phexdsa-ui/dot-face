// Impact plugin: a throw sends the whole head flying, spinning and squashing,
// and a spring brings it back. The dots under the finger dent in and snap
// back, and some fly off as sparks. The camera follows on a slower spring
// and shakes on hard throws. A finger held still presses a dent in.
//
// Commands (events it listens for):
//   touch:kick  { u, v, vx, vy, strength, tap }   from plugins/touch.js, or any page:
//               a tap hits the face at (u, v); a drag (vx, vy) kicks it along
//   touch:poke  { u, v, down }
//   impact:fly  { on }   off: hits only dent, spark and jolt; the head does not move
//               (it springs home if it was flying). Option fly: false starts off.
//   touch:grab  { u, v, down }   the head follows the finger (from where it was
//               grabbed) until down: false; it keeps its speed when let go
// Announcements (events it emits):
//   impact:hit      { strength, u, v, dir: [x, y, z], spin: [x, y, z],
//                     region (name of the face part hit, or null), dented, sparks }
//   impact:wall     { edge: 'left' | 'right' | 'top' | 'bottom', speed }
//   impact:settled  {}   once everything is back at rest
//
// Part wobble: the face part that is hit jolts (jaw drops, lids slam, brows
// jump) on small springs, written into this plugin's additive layer
// (priority 25, above expression, tracking and voice). The eyes flinch on
// every hit and glance against the throw.
//
// Needs ctx.camera and ctx.rig; dents, sparks and pokes also ctx.dots.
// Settings: config.impact.body, .dent, .sparks, .poke and .camera.
// At rest it hands the rig no body and the camera a zero offset, so the
// face is exactly as it would be without this plugin.

const BODY = {
  stiffness: 40, damping: 0.3, push: 7, depth: 0.6, spin: 0.5,
  spinStiffness: 30, spinDamping: 0.3, squash: 0.25,
  maxOffset: 3, wallMargin: 0.5, wallBounce: 0.6, carry: 1,
  tapPush: 3, tapSpin: 3, reach: 1.1, drag: 1, grab: 300,
};
const DENT = { radius: 0.15, push: 2.5, depth: 0.7, wait: [0.04, 0.12], stiff: [2, 5] };
const SPARKS = { share: 0.3, core: 0.5, speed: 1.2, max: 400 };
const POKE = { radius: 0.12, force: 9, refresh: 0.2 };
const WOBBLE = { stiffness: 120, damping: 0.25, gain: 1 };

// Speed (parameter units per second, at full strength) given to each
// parameter when a region is hit. 'any' applies to every hit.
export const JOLTS = {
  mouth: { jawOpen: 6, mouthWide: 3 },
  jaw: { jawOpen: 7 },
  eye: { eyeClose: 10, eyeSquint: 4 },
  brow: { browRaise: 6, browInnerUp: 3 },
  skull: { browRaise: 4 },
  cheek: { cheekRaise: 6, eyeSquint: 3 },
  nose: { noseWrinkle: 7, upperLipRaise: 3 },
  any: { eyeClose: 4 },
};
const GLANCE = 4; // gaze speed against the throw, at full strength

const CAMERA = { follow: 0.3, stiffness: 15, damping: 0.6, shake: 0.04, shakeDecay: 1.5, roll: 0.3 };
const MAX_STEP = 1 / 120;
const REST = 2e-3;      // below this (and speeds below 10x) the head snaps to rest, under a pixel

import { REGIONS, REGION_COUNT } from '../face/regions.js';

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.sqrt(dot(a, a));

// out = rotation matrix (row by row) for the rotation vector r (Rodrigues).
function rotation(out, r) {
  const angle = len(r);
  if (angle < 1e-9) { out.set([1, 0, 0, 0, 1, 0, 0, 0, 1]); return out; }
  const x = r[0] / angle, y = r[1] / angle, z = r[2] / angle;
  const c = Math.cos(angle), s = Math.sin(angle), t = 1 - c;
  out[0] = t * x * x + c;     out[1] = t * x * y - s * z; out[2] = t * x * z + s * y;
  out[3] = t * x * y + s * z; out[4] = t * y * y + c;     out[5] = t * y * z - s * x;
  out[6] = t * x * z - s * y; out[7] = t * y * z + s * x; out[8] = t * z * z + c;
  return out;
}

export default {
  name: 'impact',
  layer: { priority: 25, mode: 'add' },

  init(ctx) {
    if (!ctx.camera || !ctx.rig) throw new Error('[dotface] impact needs ctx.camera and ctx.rig');
    this.ctx = ctx;
    this.body = { ...BODY, ...ctx.config.impact?.body };
    this.cam = { ...CAMERA, ...ctx.config.impact?.camera };
    this.dent = { ...DENT, ...ctx.config.impact?.dent };
    this.sparks = { ...SPARKS, ...ctx.config.impact?.sparks };
    this.press = { ...POKE, ...ctx.config.impact?.poke };
    this.regionWeight = new Float64Array(REGION_COUNT);
    this.near = null;          // dots near a pressing finger (Int32Array), gathered on demand
    this.nearCount = 0;
    this.poking = null;        // { u, v } while a finger presses
    this.gathered = 0;         // seconds since the near list was gathered

    this.pos = [0, 0, 0];      // head offset, world units
    this.vel = [0, 0, 0];
    this.turn = [0, 0, 0];     // rotation vector, radians
    this.spin = [0, 0, 0];     // its rate
    this.camPos = [0, 0, 0];   // camera follow
    this.camVel = [0, 0, 0];
    this.trauma = 0;
    this.clock = 0;
    this.resting = true;

    this.R = new Float64Array(9);
    this.state = { matrix: new Float64Array(9), offset: this.pos };
    this.p = [0, 0, 0, 0];     // projection scratch

    this.wobble = { ...WOBBLE, ...ctx.config.impact?.wobble };
    this.springs = new Map(); // parameter -> { x, v }

    ctx.events.on('touch:kick', (e = {}) => this.kick(e));
    // Off: hits only dent, spark and jolt the parts; the head stays put (a
    // dot face lined up on a real one, e.g. camview mask).
    this.fly = ctx.options.fly ?? true;
    ctx.events.on('impact:fly', (e = {}) => {
      this.fly = e.on ?? !this.fly;
      if (!this.fly) { this.grabbing = null; this.carry(false); for (const a of [this.vel, this.spin]) a.fill(0); }
    });
    ctx.events.on('touch:grab', (e = {}) => this.grab(e.u ?? 0.5, e.v ?? 0.5, !!e.down));
    ctx.events.on('touch:poke', (e = {}) => {
      this.poking = e.down ? { u: e.u ?? 0.5, v: e.v ?? 0.5 } : null;
      this.gathered = Infinity; // gather again at the new place
    });
  },

  // The camera's right, up and back (towards the viewer) in world axes.
  axes() {
    const m = this.ctx.camera.view;
    return [[m[0], m[4], m[8]], [m[1], m[5], m[9]], [m[2], m[6], m[10]]];
  },

  // Where the head's middle is on screen, and how many pixels one world unit
  // covers there. null if it is behind the camera.
  screen() {
    const cam = this.ctx.camera;
    if (!cam.project(this.p, this.pos[0], this.pos[1], this.pos[2])) return null;
    return { x: this.p[0], y: this.p[1], ppu: cam.focal / this.p[3] };
  },

  // A tap (vx = vy = 0, or tap: true) hits the face where the finger is:
  // it is pushed back into the screen there and turns away from the finger.
  // A tap off the face does nothing. A drag (vx, vy) nudges the head along.
  kick({ u = 0.5, v = 0.5, vx = 0, vy = 0, strength = 1, tap } = {}) {
    const b = this.body;
    const cam = this.ctx.camera;
    const speed = Math.hypot(vx, vy);
    const tapped = tap ?? !(speed > 0);
    if (!(strength > 0)) return false;
    const [right, up, back] = this.axes();
    const ux = tapped ? 0 : vx / speed, uy = tapped ? 0 : -vy / speed; // screen y runs down
    const s = Math.min(1, strength);

    if (tapped) {
      const at = this.screen();
      if (!at || Math.hypot(u * cam.width - at.x, v * cam.height - at.y) > b.reach * at.ppu) return false;
    }

    // A tap pushes straight in; a drag pushes along the finger, and a bit in.
    const dir = [0, 0, 0];
    const p = tapped ? b.tapPush * s : b.push * b.drag * s;
    for (let i = 0; i < 3; i++) {
      dir[i] = tapped ? -back[i] * p : (right[i] * ux + up[i] * uy) * p - back[i] * b.depth * p;
    }
    if (this.fly) for (let i = 0; i < 3; i++) this.vel[i] += dir[i];

    // Spin: the finger's lever arm about the head's middle (r x J).
    const at = this.screen();
    let rx = 0, ry = 0;
    if (at) {
      rx = (u * cam.width - at.x) / at.ppu;
      ry = -(v * cam.height - at.y) / at.ppu;
      const l = Math.hypot(rx, ry);
      if (l > 1) { rx /= l; ry /= l; }
    }
    const r = [0, 0, 0];
    for (let i = 0; i < 3; i++) r[i] = right[i] * rx + up[i] * ry + back[i] * 0.6;
    const twist = b.spin * (tapped ? b.tapSpin : 1);
    const spin = [
      (r[1] * dir[2] - r[2] * dir[1]) * twist,
      (r[2] * dir[0] - r[0] * dir[2]) * twist,
      (r[0] * dir[1] - r[1] * dir[0]) * twist,
    ];
    if (this.fly) {
      for (let i = 0; i < 3; i++) this.spin[i] += spin[i];
      this.trauma = Math.min(1, this.trauma + 0.6 * strength);
      if (this.resting) this.carry(true);
    }
    this.resting = false;
    const local = this.hit(u, v, dir, strength);
    this.jolt(local.region, strength, ux, uy);
    this.ctx.events.emit('impact:hit', { strength, u, v, dir, spin, ...local });
    return true;
  },

  // The head follows a finger: the first call (down) grabs it where it is,
  // later ones move the target, down: false lets go. On screen the head
  // moves with the finger, the camera's follow taken into account.
  grab(u, v, down) {
    const cam = this.ctx.camera;
    const px = u * cam.width, py = v * cam.height;
    if (!down || !this.fly) { this.grabbing = null; return false; }
    if (!this.grabbing) {
      const at = this.screen();
      if (!at) return false;
      this.grabbing = { fx: px, fy: py, from: [...this.pos], ppu: at.ppu, target: [...this.pos] };
      if (this.resting) this.carry(true);
      this.resting = false;
    }
    const g = this.grabbing;
    const [right, up] = this.axes();
    const k = 1 / (g.ppu * Math.max(0.2, 1 - this.cam.follow));
    const dx = (px - g.fx) * k, dy = -(py - g.fy) * k;
    for (let i = 0; i < 3; i++) g.target[i] = g.from[i] + right[i] * dx + up[i] * dy;
    const l = len(g.target);
    if (l > this.body.maxOffset) for (let i = 0; i < 3; i++) g.target[i] *= this.body.maxOffset / l;
    return true;
  },

  // Kicks the springs of the face part that was hit.
  jolt(region, strength, ux, uy) {
    const gain = this.wobble.gain * strength;
    const push = (name, speed) => {
      if (!(name in this.ctx.layers.defs)) return;
      let sp = this.springs.get(name);
      if (!sp) this.springs.set(name, (sp = { x: 0, v: 0 }));
      sp.v += speed * gain;
    };
    for (const [name, speed] of Object.entries(JOLTS.any)) push(name, speed);
    for (const [name, speed] of Object.entries(JOLTS[region] ?? {})) push(name, speed);
    push('gazeX', -ux * GLANCE);
    push('gazeY', -uy * GLANCE);
  },

  // Writes the wobble into the layer; nothing at all at rest.
  params(out) {
    for (const key in out) if (!this.springs.has(key)) delete out[key];
    for (const [name, sp] of this.springs) out[name] = sp.x;
  },

  // Is dot i on the face (not unborn, arriving or holding)?
  live(i) {
    const st = this.ctx.dots.state[i];
    return st === 2 || st === 3; // STATE.ARRIVING, STATE.HOLDING
  },

  // Screen distance of dot i from the pixel (px, py), or -1 if the dot is
  // behind the camera or on the far half of the head (farther than `far`).
  distance(i, px, py, far = Infinity) {
    const pos = this.ctx.dots.position;
    const o = i * 3;
    if (!this.ctx.camera.project(this.p, pos[o], pos[o + 1], pos[o + 2])) return -1;
    if (this.p[3] > far) return -1;
    return Math.hypot(this.p[0] - px, this.p[1] - py);
  },

  // View distance beyond which a dot is on the far half of the head.
  far() {
    const at = this.screen();
    return at ? this.p[3] : Infinity;
  },

  // The local part of a throw: dent the dots near the finger, let some fly.
  hit(u, v, dir, strength) {
    const dots = this.ctx.dots;
    if (!dots) return { region: null, dented: 0, sparks: 0 };
    const cam = this.ctx.camera;
    const dt = this.dent, sp = this.sparks;
    const px = u * cam.width, py = v * cam.height;
    const reach = dt.radius * Math.min(cam.width, cam.height);
    const [, , back] = this.axes();
    const p = Math.hypot(dir[0], dir[1], dir[2]) || 1;
    const vel = dots.velocity;
    const rng = this.ctx.rng;
    const weights = this.regionWeight.fill(0);
    const far = this.far();
    let dented = 0, sparks = 0;

    for (let i = 0; i < dots.capacity; i++) {
      if (!this.live(i)) continue;
      const d = this.distance(i, px, py, far);
      if (d < 0 || d >= reach) continue;
      const w = (1 - d / reach) ** 2;
      weights[dots.region[i]] += w;
      const o = i * 3;
      const fly = sparks < sp.max && d < reach * sp.core && rng.next() < sp.share * strength;
      if (fly) {
        // A spark: off the face, towards the viewer and along the throw.
        const s = sp.speed * strength * (0.6 + 0.8 * rng.next());
        dots.retire(i);
        for (let k = 0; k < 3; k++) {
          vel[o + k] += (back[k] * 0.8 + dir[k] / p + (rng.next() - 0.5)) * s;
        }
        sparks++;
        continue;
      }
      // A dent: pushed into the face and along the throw, then snapped back.
      const s = dt.push * strength * w;
      for (let k = 0; k < 3; k++) {
        vel[o + k] += (-back[k] * dt.depth + (dir[k] / p) * (1 - dt.depth)) * s;
      }
      dots.release(i, dt.wait[0] + (dt.wait[1] - dt.wait[0]) * w, dt.stiff[0] + (dt.stiff[1] - dt.stiff[0]) * w);
      dented++;
    }

    let best = -1;
    for (let r = 0; r < REGION_COUNT; r++) if (weights[r] > 0 && (best < 0 || weights[r] > weights[best])) best = r;
    return { region: best < 0 ? null : REGIONS[best], dented, sparks };
  },

  // A pressing finger pushes the dots near it into the face, every frame.
  forces(dots) {
    const poke = this.poking;
    if (!poke || !dots) return;
    const cam = this.ctx.camera;
    const px = poke.u * cam.width, py = poke.v * cam.height;
    const reach = this.press.radius * Math.min(cam.width, cam.height);
    const N = dots.capacity;

    // Gather the dots within reach (with room to spare) now and then.
    if (this.gathered >= this.press.refresh) {
      if (!this.near || this.near.length < N) this.near = new Int32Array(N); // the dots may have been swapped
      let n = 0;
      const far = this.far();
      for (let i = 0; i < N; i++) {
        if (!this.live(i)) continue;
        const d = this.distance(i, px, py, far);
        if (d >= 0 && d < reach * 1.5) this.near[n++] = i;
      }
      this.nearCount = n;
      this.gathered = 0;
    }

    const [, , back] = this.axes();
    const force = dots.force;
    for (let n = 0; n < this.nearCount; n++) {
      const i = this.near[n];
      if (!this.live(i)) continue;
      const d = this.distance(i, px, py);
      if (d < 0 || d >= reach) continue;
      const w = (1 - d / reach) ** 2 * this.press.force;
      const o = i * 3;
      force[o] -= back[0] * w;
      force[o + 1] -= back[1] * w;
      force[o + 2] -= back[2] * w;
    }
  },

  // Keeps the head's middle on screen: bounce off the edges, and a hard limit.
  walls() {
    const b = this.body;
    const at = this.screen();
    if (!at) return;
    const cam = this.ctx.camera;
    const margin = b.wallMargin * at.ppu;
    const [right, up] = this.axes();
    const hit = (axis, outwards, edge) => {
      const along = dot(this.vel, axis);
      if (along * outwards <= 0) return; // already coming back
      for (let i = 0; i < 3; i++) this.vel[i] -= (1 + b.wallBounce) * along * axis[i];
      this.ctx.events.emit('impact:wall', { edge, speed: Math.abs(along) });
    };
    if (at.x < margin) hit(right, -1, 'left');
    else if (at.x > cam.width - margin) hit(right, 1, 'right');
    if (at.y < margin) hit(up, 1, 'top');
    else if (at.y > cam.height - margin) hit(up, -1, 'bottom');

    const l = len(this.pos);
    if (l > b.maxOffset) {
      const n = this.pos.map((c) => c / l);
      for (let i = 0; i < 3; i++) this.pos[i] = n[i] * b.maxOffset;
      const out = dot(this.vel, n);
      if (out > 0) for (let i = 0; i < 3; i++) this.vel[i] -= out * n[i];
    }
  },

  step(h) {
    const kw = this.wobble.stiffness, dw = 2 * this.wobble.damping * Math.sqrt(kw);
    for (const sp of this.springs.values()) {
      sp.v += (-kw * sp.x - dw * sp.v) * h;
      sp.x += sp.v * h;
    }
    const b = this.body;
    const c = this.cam;
    const k = b.stiffness, d = 2 * b.damping * Math.sqrt(k);
    const kr = b.spinStiffness, dr = 2 * b.spinDamping * Math.sqrt(kr);
    const kc = c.stiffness, dc = 2 * c.damping * Math.sqrt(kc);
    const g = this.grabbing;
    const kg = b.grab, dg = 2 * Math.sqrt(kg);
    for (let i = 0; i < 3; i++) {
      if (g) this.vel[i] += (kg * (g.target[i] - this.pos[i]) - dg * this.vel[i]) * h;
      else this.vel[i] += (-k * this.pos[i] - d * this.vel[i]) * h;
      this.pos[i] += this.vel[i] * h;
      this.spin[i] += (-kr * this.turn[i] - dr * this.spin[i]) * h;
      this.turn[i] += this.spin[i] * h;
      this.camVel[i] += (kc * (this.pos[i] * c.follow - this.camPos[i]) - dc * this.camVel[i]) * h;
      this.camPos[i] += this.camVel[i] * h;
    }
  },

  update(dt) {
    this.gathered += dt;
    if (this.resting || !(dt > 0)) return;
    const n = Math.max(1, Math.ceil(dt / MAX_STEP));
    for (let s = 0; s < n; s++) this.step(dt / n);
    if (this.grabbing) { this.pose(); return; } // held: no walls, never at rest
    this.walls();
    this.clock += dt;
    this.trauma = Math.max(0, this.trauma - this.cam.shakeDecay * dt);

    const small = (a, limit) => Math.abs(a[0]) < limit && Math.abs(a[1]) < limit && Math.abs(a[2]) < limit;
    const still = small(this.pos, REST) && small(this.turn, REST) && small(this.camPos, REST)
      && small(this.vel, REST * 10) && small(this.spin, REST * 10) && small(this.camVel, REST * 10);
    let calm = true;
    for (const sp of this.springs.values()) if (Math.abs(sp.x) >= REST || Math.abs(sp.v) >= REST * 10) calm = false;
    if (still && calm && this.trauma === 0) {
      this.rest();
      this.ctx.events.emit('impact:settled', {});
      return;
    }
    this.pose();
  },

  // Hands the rig the body matrix and the camera its offset.
  pose() {
    const b = this.body;
    const M = this.state.matrix;
    rotation(this.R, this.turn);

    // Squash and stretch along the motion, keeping the volume.
    const speed = len(this.vel);
    const s = 1 + b.squash * Math.min(1, speed / b.push);
    const a = 1 / Math.sqrt(s);
    const n = speed > 1e-6 ? this.vel.map((v) => v / speed) : [0, 0, 1];
    for (let r = 0; r < 3; r++) {
      for (let col = 0; col < 3; col++) {
        // (R S)[r][col], with S = a I + (s - a) n n^T
        let sum = 0;
        for (let k = 0; k < 3; k++) {
          const S = (k === col ? a : 0) + (s - a) * n[k] * n[col];
          sum += this.R[r * 3 + k] * S;
        }
        M[r * 3 + col] = sum;
      }
    }
    this.ctx.rig.setBody(this.state);

    const off = this.ctx.camera.offset;
    const c = this.cam;
    const shake = c.shake * this.trauma * this.trauma;
    const t = this.clock;
    for (let i = 0; i < 3; i++) off.target[i] = this.camPos[i];
    off.yaw = shake * (Math.sin(t * 37) + 0.5 * Math.sin(t * 61 + 1));
    off.pitch = shake * (Math.sin(t * 41 + 2) + 0.5 * Math.sin(t * 53 + 3));
    const [, , back] = this.axes();
    off.roll = -c.roll * dot(this.turn, back) + shake * Math.sin(t * 47 + 4);
  },

  // While thrown, every part of the face takes the same share of the body's
  // movement. Normally the mouth and jaw follow more closely than the rest
  // (physics.follow), which would tear the face in two during a throw.
  carry(on) {
    const follow = this.ctx.dots?.physics?.follow;
    if (!follow) return;
    if (on) {
      this.savedFollow = Float32Array.from(follow);
      follow.fill(this.body.carry);
    } else if (this.savedFollow) {
      follow.set(this.savedFollow);
      this.savedFollow = null;
    }
  },

  // Everything back to exactly zero.
  rest() {
    this.carry(false);
    this.grabbing = null;
    this.springs.clear();
    for (const a of [this.pos, this.vel, this.turn, this.spin, this.camPos, this.camVel]) a.fill(0);
    this.trauma = 0;
    this.resting = true;
    this.ctx.rig.setBody(null);
    const off = this.ctx.camera.offset;
    off.yaw = 0; off.pitch = 0; off.roll = 0; off.distance = 0;
    off.target.fill(0);
  },

  get offset() { return this.pos; },
  get moving() { return !this.resting; },

  dispose() {
    this.rest();
  },
};
