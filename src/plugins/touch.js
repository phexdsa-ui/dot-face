// Touch plugin: a fast drag throws the face, a slow drag still turns the
// camera (camera.attachPointer), two fingers still zoom.
//
// Announcements (events it emits):
//   touch:kick  { u, v, vx, vy, strength, first }
//               u, v: finger on the canvas, 0..1 from the top left
//               vx, vy: finger speed in screen short sides per second (+y down)
//               strength: 0.35 .. 1; first: the first throw of this drag
//
// Options: canvas (the element to listen on; default ctx.renderer?.canvas).
// Settings: config.impact.touch.
//
// When a drag turns fast, the camera turn it made so far is taken back and
// the camera stops turning until the finger lifts.

const DEFAULTS = { throwSpeed: 1.2, fullSpeed: 5, window: 0.06, repeat: 0.15 };

// Gesture maths without the DOM, so tests can feed it exact times.
// Positions in screen short sides, times in seconds.
export function createThrowTracker(settings = {}) {
  const cfg = { ...DEFAULTS, ...settings };
  const samples = []; // { x, y, t } of the one finger, oldest first
  let id = null;
  let fingers = 0;
  let lastKick = -Infinity;
  let thrown = false;

  function down(pointerId, x, y, t) {
    fingers++;
    if (fingers > 1) { id = null; samples.length = 0; return; } // pinch: no throws
    id = pointerId;
    samples.length = 0;
    samples.push({ x, y, t });
    thrown = false;
    lastKick = -Infinity;
  }

  // Returns a throw { x, y, vx, vy, speed, strength, first } or null.
  function move(pointerId, x, y, t) {
    if (pointerId !== id) return null;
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

  function up(pointerId) {
    fingers = Math.max(0, fingers - 1);
    if (pointerId === id) { id = null; samples.length = 0; }
  }

  return {
    down, move, up, settings: cfg,
    get thrown() { return thrown; },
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
    const place = (e) => {
      const r = el.getBoundingClientRect();
      return [(e.clientX - r.left) / unit(), (e.clientY - r.top) / unit()];
    };

    this.down = (e) => {
      const [x, y] = place(e);
      this.tracker.down(e.pointerId, x, y, e.timeStamp / 1000);
      const cam = ctx.camera;
      if (this.tracker.fingers === 1 && cam) this.goal = { yaw: cam.goal.yaw, pitch: cam.goal.pitch };
    };
    this.move = (e) => {
      const [x, y] = place(e);
      const hit = this.tracker.move(e.pointerId, x, y, e.timeStamp / 1000);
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
      this.tracker.up(e.pointerId);
      if (this.tracker.fingers === 0) ctx.camera?.holdOrbit?.(false);
    };

    el.addEventListener('pointerdown', this.down);
    el.addEventListener('pointermove', this.move);
    el.addEventListener('pointerup', this.up);
    el.addEventListener('pointercancel', this.up);
  },

  dispose() {
    const el = this.el;
    el.removeEventListener('pointerdown', this.down);
    el.removeEventListener('pointermove', this.move);
    el.removeEventListener('pointerup', this.up);
    el.removeEventListener('pointercancel', this.up);
    this.ctx.camera?.holdOrbit?.(false);
  },
};
