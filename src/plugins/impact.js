// Impact plugin: a throw sends the whole head flying, spinning and squashing,
// and a spring brings it back. The camera follows on a slower spring and
// shakes on hard throws.
//
// Commands (events it listens for):
//   touch:kick  { u, v, vx, vy, strength }   from plugins/touch.js, or any page
// Announcements (events it emits):
//   impact:hit      { strength, u, v, dir: [x, y, z], spin: [x, y, z] }
//   impact:wall     { edge: 'left' | 'right' | 'top' | 'bottom', speed }
//   impact:settled  {}   once everything is back at rest
//
// Needs ctx.camera and ctx.rig. Settings: config.impact.body and .camera.
// At rest it hands the rig no body and the camera a zero offset, so the
// face is exactly as it would be without this plugin.

const BODY = {
  stiffness: 40, damping: 0.3, push: 7, depth: 0.6, spin: 0.5,
  spinStiffness: 30, spinDamping: 0.3, squash: 0.25,
  maxOffset: 3, wallMargin: 0.5, wallBounce: 0.6,
};
const CAMERA = { follow: 0.5, stiffness: 15, damping: 0.6, shake: 0.04, shakeDecay: 1.5, roll: 0.3 };
const MAX_STEP = 1 / 120;
const REST = 2e-3;      // below this (and speeds below 10x) the head snaps to rest, under a pixel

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

  init(ctx) {
    if (!ctx.camera || !ctx.rig) throw new Error('[dotface] impact needs ctx.camera and ctx.rig');
    this.ctx = ctx;
    this.body = { ...BODY, ...ctx.config.impact?.body };
    this.cam = { ...CAMERA, ...ctx.config.impact?.camera };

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

    ctx.events.on('touch:kick', (e = {}) => this.kick(e));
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

  kick({ u = 0.5, v = 0.5, vx = 0, vy = 0, strength = 1 } = {}) {
    const b = this.body;
    const cam = this.ctx.camera;
    const speed = Math.hypot(vx, vy);
    if (!(speed > 0) || !(strength > 0)) return false;
    const [right, up, back] = this.axes();
    const ux = vx / speed, uy = -vy / speed; // screen y runs down
    const p = b.push * Math.min(1, strength);

    // Throw: along the finger, and some of it into the background.
    const dir = [0, 0, 0];
    for (let i = 0; i < 3; i++) dir[i] = (right[i] * ux + up[i] * uy) * p - back[i] * b.depth * p;
    for (let i = 0; i < 3; i++) this.vel[i] += dir[i];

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
    const spin = [
      (r[1] * dir[2] - r[2] * dir[1]) * b.spin,
      (r[2] * dir[0] - r[0] * dir[2]) * b.spin,
      (r[0] * dir[1] - r[1] * dir[0]) * b.spin,
    ];
    for (let i = 0; i < 3; i++) this.spin[i] += spin[i];

    this.trauma = Math.min(1, this.trauma + 0.6 * strength);
    this.resting = false;
    this.ctx.events.emit('impact:hit', { strength, u, v, dir, spin });
    return true;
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
    const b = this.body;
    const c = this.cam;
    const k = b.stiffness, d = 2 * b.damping * Math.sqrt(k);
    const kr = b.spinStiffness, dr = 2 * b.spinDamping * Math.sqrt(kr);
    const kc = c.stiffness, dc = 2 * c.damping * Math.sqrt(kc);
    for (let i = 0; i < 3; i++) {
      this.vel[i] += (-k * this.pos[i] - d * this.vel[i]) * h;
      this.pos[i] += this.vel[i] * h;
      this.spin[i] += (-kr * this.turn[i] - dr * this.spin[i]) * h;
      this.turn[i] += this.spin[i] * h;
      this.camVel[i] += (kc * (this.pos[i] * c.follow - this.camPos[i]) - dc * this.camVel[i]) * h;
      this.camPos[i] += this.camVel[i] * h;
    }
  },

  update(dt) {
    if (this.resting || !(dt > 0)) return;
    const n = Math.max(1, Math.ceil(dt / MAX_STEP));
    for (let s = 0; s < n; s++) this.step(dt / n);
    this.walls();
    this.clock += dt;
    this.trauma = Math.max(0, this.trauma - this.cam.shakeDecay * dt);

    const small = (a, limit) => Math.abs(a[0]) < limit && Math.abs(a[1]) < limit && Math.abs(a[2]) < limit;
    const still = small(this.pos, REST) && small(this.turn, REST) && small(this.camPos, REST)
      && small(this.vel, REST * 10) && small(this.spin, REST * 10) && small(this.camVel, REST * 10);
    if (still && this.trauma === 0) {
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

  // Everything back to exactly zero.
  rest() {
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
