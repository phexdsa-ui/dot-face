// Touch plugin: one finger, one meaning. Where a touch lands decides whose it
// is; how it moves then decides what it does, once, until the finger lifts.
//
// A touch on the face (within faceReach head radii of the head's middle):
//   lifts within tapTime, unmoved    a tap: hits the face there
//   stays put for holdTime           a press: dents the face, can drag the dent
//   moves farther than slop          a stroke: the dent follows the finger and the
//                                    head is pulled along, wobbling (touch:wobble)
//   a stroke that is long and fast   kicks the face along the finger on lifting
//     when the finger lifts          (kickLength, kickSpeed; fullSpeed = full strength)
// The view never turns during a touch on the face.
//
// A touch beside the face turns the view (camera.attachPointer) and hits nothing.
// Turning sticks: a touch within dragGrace seconds of a turning drag's end
// turns the view again, wherever it lands, so a quick re-grab never hits.
// A second finger is the camera's (pinch zoom); the first finger's gesture ends.
//
// Announcements (events it emits):
//   touch:kick   { u, v, tap: true, strength }        a tap, on lifting
//   touch:kick   { u, v, vx, vy, strength }           a fast long stroke, on lifting
//                vx, vy: finger speed (screen short sides a second, y down)
//   touch:poke   { u, v, down }                       a press or stroke, its moves, its end
//   touch:wobble { dx, dy }                           each move of a stroke (short sides)
//                u, v: finger on the canvas, 0..1 from the top left
//
// Options: canvas (the element to listen on; default ctx.renderer?.canvas).
// Settings: config.impact.touch.

const DEFAULTS = {
  slop: 0.04, tapTime: 0.35, holdTime: 0.45, tapStrength: 0.7,
  faceReach: 1.1, kickLength: 0.25, kickSpeed: 1.5, fullSpeed: 5, window: 0.08, dragGrace: 0.8,
};

// Gesture logic without the DOM, so tests can feed it exact times.
// Positions in screen short sides, times in seconds.
// state: 'idle' | 'pending' (not decided yet) | 'drag' (turns the view) |
//        'stroke' (on the face) | 'press' | 'multi'
export function createGesture(settings = {}) {
  const cfg = { ...DEFAULTS, ...settings };
  let state = 'idle';
  let id = null;
  let fingers = 0;
  let face = false;
  let length = 0;
  let dragEnd = -Infinity; // when the last turning drag lifted
  const start = { x: 0, y: 0, t: 0 };
  const at = { x: 0, y: 0, t: 0 };
  const trail = []; // recent { x, y, t } of a stroke, for its release speed

  // Each call returns what was decided or changed: null, { drag },
  // { tap: { x, y } }, { press: { x, y } }, { release } (a press or stroke ended),
  // { stroke: { x, y, dx, dy } }, { kick: { x, y, vx, vy, strength } }.

  function down(pointerId, x, y, t, onFace = true) {
    fingers++;
    if (fingers > 1) {
      const was = state;
      state = 'multi';
      id = null;
      return was === 'press' || was === 'stroke' ? { release: true } : null;
    }
    id = pointerId;
    face = !!onFace && !(t - dragEnd < cfg.dragGrace);
    state = 'pending';
    length = 0;
    trail.length = 0;
    start.x = at.x = x; start.y = at.y = y; start.t = at.t = t;
    trail.push({ x, y, t });
    return null;
  }

  function move(pointerId, x, y, t = at.t) {
    if (pointerId !== id) return null;
    const dx = x - at.x, dy = y - at.y;
    at.x = x; at.y = y; at.t = t;
    if (state === 'pending' && Math.hypot(x - start.x, y - start.y) > cfg.slop) {
      if (!face) { state = 'drag'; return { drag: true }; }
      state = 'stroke';
      length = Math.hypot(x - start.x, y - start.y);
      trail.push({ x, y, t });
      return { stroke: { x, y, dx: x - start.x, dy: y - start.y } };
    }
    if (state === 'stroke') {
      length += Math.hypot(dx, dy);
      trail.push({ x, y, t });
      while (trail.length > 2 && trail[1].t < t - cfg.window) trail.shift();
      return { stroke: { x, y, dx, dy } };
    }
    if (state === 'press') return { press: { x, y } };
    return null;
  }

  // Call every frame: a finger that stays put sends no events.
  function tick(t) {
    if (state === 'pending' && face && t - start.t >= cfg.holdTime) {
      state = 'press';
      return { press: { x: at.x, y: at.y } };
    }
    return null;
  }

  // Finger speed over the last moments of a stroke, up to the lift at t.
  // A finger that stopped before lifting has slowed down: no kick.
  function release(t) {
    let from = trail[0];
    for (const p of trail) if (p.t >= t - cfg.window) { from = p; break; }
    if (from === trail[trail.length - 1] && trail.length > 1) from = trail[trail.length - 2];
    const span = Math.max(1e-3, t - from.t);
    return { vx: (at.x - from.x) / span, vy: (at.y - from.y) / span };
  }

  function up(pointerId, t) {
    fingers = Math.max(0, fingers - 1);
    let result = null;
    if (pointerId === id) {
      if (state === 'pending' && face && t - start.t <= cfg.tapTime) result = { tap: { x: start.x, y: start.y } };
      else if (state === 'press') result = { release: true };
      else if (state === 'drag') dragEnd = t;
      else if (state === 'stroke') {
        result = { release: true };
        const { vx, vy } = release(t);
        const speed = Math.hypot(vx, vy);
        if (length >= cfg.kickLength && speed >= cfg.kickSpeed) {
          const k = Math.min(1, Math.max(0, (speed - cfg.kickSpeed) / Math.max(1e-6, cfg.fullSpeed - cfg.kickSpeed)));
          result.kick = { x: start.x, y: start.y, vx, vy, strength: 0.35 + 0.65 * k };
        }
      }
      id = null;
      state = fingers > 0 ? 'multi' : 'idle';
    } else if (fingers === 0) {
      state = 'idle';
    }
    return result;
  }

  return {
    down, move, tick, up, settings: cfg, at,
    get state() { return state; },
    get fingers() { return fingers; },
    get onFace() { return face; },
    get length() { return length; },
  };
}

export default {
  name: 'touch',

  init(ctx) {
    this.ctx = ctx;
    const el = ctx.options.canvas ?? ctx.renderer?.canvas;
    if (!el) throw new Error('[dotface] touch needs a canvas');
    this.el = el;
    this.gesture = createGesture(ctx.config.impact?.touch);
    this.pressed = false;
    this.p = [0, 0, 0, 0];

    const unit = () => Math.max(1, Math.min(el.clientWidth, el.clientHeight));
    const place = (e) => {
      const r = el.getBoundingClientRect();
      return [(e.clientX - r.left) / unit(), (e.clientY - r.top) / unit()];
    };
    // Canvas shares from short-side units.
    this.share = (x, y) => ({
      u: (x * unit()) / Math.max(1, el.clientWidth),
      v: (y * unit()) / Math.max(1, el.clientHeight),
    });
    // One clock for pointer events and frames (event timeStamps may use another).
    const now = () => performance.now() / 1000;

    this.down = (e) => {
      const [x, y] = place(e);
      const r = this.gesture.down(e.pointerId, x, y, now(), this.onFace(x, y));
      // A touch on the face never turns the view; two fingers are the camera's.
      const s = this.gesture.state;
      ctx.camera?.holdOrbit?.(s === 'pending' && this.gesture.onFace);
      this.handle(r);
    };
    this.move = (e) => {
      const [x, y] = place(e);
      this.handle(this.gesture.move(e.pointerId, x, y, now()));
    };
    this.up = (e) => {
      this.handle(this.gesture.up(e.pointerId, now()));
      const s = this.gesture.state;
      if (s !== 'press' && s !== 'stroke') ctx.camera?.holdOrbit?.(false);
    };
    this.tick = () => this.handle(this.gesture.tick(now()));

    el.addEventListener('pointerdown', this.down);
    el.addEventListener('pointermove', this.move);
    el.addEventListener('pointerup', this.up);
    el.addEventListener('pointercancel', this.up);
  },

  // Is the finger (short-side units) on the head, wherever it was thrown?
  onFace(x, y) {
    const cam = this.ctx.camera;
    if (!cam?.project) return true;
    const o = this.ctx.rig?.body?.offset ?? [0, 0, 0];
    if (!cam.project(this.p, o[0], o[1], o[2])) return false;
    const { u, v } = this.share(x, y);
    const ppu = cam.focal / this.p[3];
    return Math.hypot(u * cam.width - this.p[0], v * cam.height - this.p[1]) <= this.gesture.settings.faceReach * ppu;
  },

  handle(r) {
    if (!r) return;
    const { ctx } = this;
    if (r.drag) ctx.camera?.holdOrbit?.(false); // a drag beside the face: the camera turns from here
    if (r.tap) {
      ctx.events.emit('touch:kick', {
        ...this.share(r.tap.x, r.tap.y), vx: 0, vy: 0, tap: true,
        strength: this.gesture.settings.tapStrength,
      });
    }
    if (r.press) this.poke(true, r.press.x, r.press.y);
    if (r.stroke) {
      this.poke(true, r.stroke.x, r.stroke.y);
      ctx.events.emit('touch:wobble', { dx: r.stroke.dx, dy: r.stroke.dy });
    }
    if (r.release && this.pressed) this.poke(false, this.gesture.at.x, this.gesture.at.y);
    if (r.kick) {
      const { x, y, vx, vy, strength } = r.kick;
      ctx.events.emit('touch:kick', { ...this.share(x, y), vx, vy, strength });
    }
  },

  poke(down, x, y) {
    this.pressed = down;
    this.ctx.events.emit('touch:poke', { ...this.share(x, y), down });
  },

  update() {
    this.tick();
  },

  dispose() {
    if (this.pressed) this.poke(false, this.gesture.at.x, this.gesture.at.y);
    const el = this.el;
    el.removeEventListener('pointerdown', this.down);
    el.removeEventListener('pointermove', this.move);
    el.removeEventListener('pointerup', this.up);
    el.removeEventListener('pointercancel', this.up);
    this.ctx.camera?.holdOrbit?.(false);
  },
};
