// Touch plugin: a fast drag throws the face, a slow drag still turns the
// camera (camera.attachPointer), two fingers still zoom.
//
// Announcements (events it emits):
//   touch:kick  { u, v, tap: true, strength }   a quick tap hits the face (on lifting)
//   touch:kick  { u, v, vx, vy, strength, first }
//               u, v: finger on the canvas, 0..1 from the top left
//               vx, vy: finger speed in screen short sides per second (+y down)
//               strength: 0.35 .. 1; first: the first throw of this drag
//   touch:poke  { u, v, down }
//               a finger kept still presses the face (down: true), may then
//               move the dent around, and lets go on lifting (down: false)
//
// Options: canvas (the element to listen on; default ctx.renderer?.canvas).
// Settings: config.impact.touch.
//
// One finger, by what it does:
//   lifts within tapTime, having moved less than orbitSlop   a tap: hits the face
//   moves more than orbitSlop                                turns the camera (never a hit)
//   stays still for holdTime                                 presses a dent (never a hit)
//   moves fast                                               nudges the face (a throw)
// The camera only turns once the finger has moved orbitSlop, so a tap never
// turns the view. When a drag turns fast,
// the camera turn it made so far is taken back and the camera stops turning
// until the finger lifts.

const DEFAULTS = {
  throwSpeed: 1.2, fullSpeed: 5, window: 0.06, repeat: 0.15,
  holdTime: 0.2, holdSlop: 0.02, orbitSlop: 0.06, tapTime: 0.3,
};

// Gesture maths without the DOM, so tests can feed it exact times.
// Positions in screen short sides, times in seconds.
export function createThrowTracker(settings = {}) {
  const cfg = { ...DEFAULTS, ...settings };
  const samples = []; // { x, y, t } of the one finger, oldest first
  let id = null;
  let fingers = 0;
  let lastKick = -Infinity;
  let thrown = false;
  let poking = false;
  const still = { x: 0, y: 0, t: 0 }; // where and since when the finger is still
  const at = { x: 0, y: 0 };          // the finger now
  const start = { x: 0, y: 0, t: 0 }; // where and when it touched down
  let moved = false;                  // it went farther than orbitSlop: a turn

  function down(pointerId, x, y, t) {
    fingers++;
    if (fingers > 1) { id = null; samples.length = 0; poking = false; return; } // pinch: no throws, no poke
    id = pointerId;
    samples.length = 0;
    samples.push({ x, y, t });
    thrown = false;
    poking = false;
    lastKick = -Infinity;
    still.x = at.x = start.x = x; still.y = at.y = start.y = y; still.t = start.t = t;
    moved = false;
  }

  // True once the one finger has been still for holdTime (and has not thrown).
  // Stays true until the finger lifts.
  function hold(t) {
    if (poking) return true;
    if (id === null || thrown || moved || t - still.t < cfg.holdTime) return false;
    poking = true;
    return true;
  }

  // Returns a throw { x, y, vx, vy, speed, strength, first } or null.
  function move(pointerId, x, y, t) {
    if (pointerId !== id) return null;
    at.x = x; at.y = y;
    if (!moved && Math.hypot(x - start.x, y - start.y) > cfg.orbitSlop) moved = true;
    if (Math.hypot(x - still.x, y - still.y) > cfg.holdSlop) { still.x = x; still.y = y; still.t = t; }
    if (poking) return null; // a pressing finger drags its dent, it does not throw
    samples.push({ x, y, t });
    while (samples.length > 2 && t - samples[1].t >= cfg.window) samples.shift();
    const old = samples[0];
    const span = t - old.t;
    if (span < 0.008) return null;
    const vx = (x - old.x) / span;
    const vy = (y - old.y) / span;
    const speed = Math.hypot(vx, vy);
    if (speed < cfg.throwSpeed || t - lastKick < cfg.repeat) return null;
    lastKick = t;
    const first = !thrown;
    thrown = true;
    const k = Math.min(1, (speed - cfg.throwSpeed) / Math.max(1e-6, cfg.fullSpeed - cfg.throwSpeed));
    return { x, y, vx, vy, speed, strength: 0.35 + 0.65 * k, first };
  }

  // Call before up(): the tap { x, y } (where it touched down) if the finger
  // lifting now made one, else null.
  function tap(pointerId, t) {
    if (pointerId !== id || fingers !== 1 || moved || thrown || poking) return null;
    if (t - start.t > cfg.tapTime) return null;
    return { x: start.x, y: start.y };
  }

  function up(pointerId) {
    fingers = Math.max(0, fingers - 1);
    if (pointerId === id) { id = null; samples.length = 0; poking = false; }
  }

  return {
    down, move, up, hold, tap, settings: cfg, at,
    get moved() { return moved; },
    get thrown() { return thrown; },
    get poking() { return poking; },
    get fingers() { return fingers; },
  };
}

export default {
  name: 'touch',

  init(ctx) {
    this.ctx = ctx;
    const el = ctx.options.canvas ?? ctx.renderer?.canvas;
    if (!el) throw new Error('[dotface] touch needs a canvas');
    this.el = el;
    this.tracker = createThrowTracker(ctx.config.impact?.touch);
    this.goal = null; // camera turn when the finger went down

    const unit = () => Math.max(1, Math.min(el.clientWidth, el.clientHeight));
    this.unit = unit;
    this.pressed = false; // a touch:poke { down: true } is out
    const place = (e) => {
      const r = el.getBoundingClientRect();
      return [(e.clientX - r.left) / unit(), (e.clientY - r.top) / unit()];
    };

    // One clock for pointer events and frames (event timeStamps may use another).
    const now = () => performance.now() / 1000;

    this.down = (e) => {
      const [x, y] = place(e);
      this.tracker.down(e.pointerId, x, y, now());
      const cam = ctx.camera;
      if (this.tracker.fingers === 1 && cam) {
        this.goal = { yaw: cam.goal.yaw, pitch: cam.goal.pitch };
        this.free = false;     // the camera may turn once the finger has moved far enough
        cam.holdOrbit?.(true);
      }
    };
    this.move = (e) => {
      const [x, y] = place(e);
      const hit = this.tracker.move(e.pointerId, x, y, now());
      if (!this.free && this.tracker.moved && !this.tracker.thrown && !this.tracker.poking) {
        this.free = true;
        ctx.camera?.holdOrbit?.(false);
      }
      if (this.pressed && this.tracker.poking) this.poke(true);
      if (!hit) return;
      const cam = ctx.camera;
      if (hit.first && cam) {
        // A throw, not a turn: undo this drag's turn and hold the camera.
        if (this.goal) { cam.goal.yaw = this.goal.yaw; cam.goal.pitch = this.goal.pitch; }
        cam.holdOrbit?.(true);
      }
      const s = unit();
      ctx.events.emit('touch:kick', {
        u: (hit.x * s) / Math.max(1, el.clientWidth),
        v: (hit.y * s) / Math.max(1, el.clientHeight),
        vx: hit.vx, vy: hit.vy, strength: hit.strength, first: hit.first,
      });
    };
    this.up = (e) => {
      const tap = e.type === 'pointerup' ? this.tracker.tap(e.pointerId, now()) : null;
      if (tap) {
        ctx.events.emit('touch:kick', {
          u: (tap.x * unit()) / Math.max(1, el.clientWidth),
          v: (tap.y * unit()) / Math.max(1, el.clientHeight),
          vx: 0, vy: 0, tap: true, strength: ctx.config.impact?.touch?.tapStrength ?? 0.7,
        });
      }
      this.tracker.up(e.pointerId);
      if (this.pressed && !this.tracker.poking) this.poke(false);
      if (this.tracker.fingers === 0) ctx.camera?.holdOrbit?.(false);
    };

    el.addEventListener('pointerdown', this.down);
    el.addEventListener('pointermove', this.move);
    el.addEventListener('pointerup', this.up);
    el.addEventListener('pointercancel', this.up);
  },

  // Announces the pressing finger, in canvas shares like touch:kick.
  poke(down) {
    const el = this.el;
    const s = this.unit();
    this.pressed = down;
    this.ctx.events.emit('touch:poke', {
      u: (this.tracker.at.x * s) / Math.max(1, el.clientWidth),
      v: (this.tracker.at.y * s) / Math.max(1, el.clientHeight),
      down,
    });
  },

  // A finger that stays still never sends events, so the hold is checked here.
  update() {
    if (this.pressed || this.tracker.fingers !== 1) return;
    if (this.tracker.hold(performance.now() / 1000)) {
      this.ctx.camera?.holdOrbit?.(true);
      this.poke(true);
    }
  },

  dispose() {
    if (this.pressed) this.poke(false);
    const el = this.el;
    el.removeEventListener('pointerdown', this.down);
    el.removeEventListener('pointermove', this.move);
    el.removeEventListener('pointerup', this.up);
    el.removeEventListener('pointercancel', this.up);
    this.ctx.camera?.holdOrbit?.(false);
  },
};
