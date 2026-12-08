// Touch plugin: one finger, one meaning. Each touch is decided once, then
// stays what it is until the finger lifts:
//
//   moves farther than slop          a drag: turns the view (camera.attachPointer), never hits
//   lifts within tapTime, unmoved    a tap: hits the face where it touched down
//   stays put for holdTime           a press: dents the face, can drag the dent, never hits
//   a second finger                  the camera's (pinch zoom); the first finger's gesture ends
//
// Until a touch is decided the camera does not turn, so a tap never turns
// the view; once it is a drag the camera turns from there on.
//
// Announcements (events it emits):
//   touch:kick  { u, v, tap: true, strength }   a tap, on lifting
//   touch:poke  { u, v, down }                   a press, its moves, and its end
//               u, v: finger on the canvas, 0..1 from the top left
//
// Options: canvas (the element to listen on; default ctx.renderer?.canvas).
// Settings: config.impact.touch.

const DEFAULTS = { slop: 0.04, tapTime: 0.35, holdTime: 0.45, tapStrength: 0.7 };

// Gesture logic without the DOM, so tests can feed it exact times.
// Positions in screen short sides, times in seconds.
// state: 'idle' | 'pending' (not decided yet) | 'drag' | 'press' | 'multi'
export function createGesture(settings = {}) {
  const cfg = { ...DEFAULTS, ...settings };
  let state = 'idle';
  let id = null;
  let fingers = 0;
  const start = { x: 0, y: 0, t: 0 };
  const at = { x: 0, y: 0 };

  // Each call returns what was decided or changed: null, { drag },
  // { tap: { x, y } }, { press: { x, y } }, { release } (a press ended).

  function down(pointerId, x, y, t) {
    fingers++;
    if (fingers > 1) {
      const was = state;
      state = 'multi';
      id = null;
      return was === 'press' ? { release: true } : null;
    }
    id = pointerId;
    state = 'pending';
    start.x = at.x = x; start.y = at.y = y; start.t = t;
    return null;
  }

  function move(pointerId, x, y) {
    if (pointerId !== id) return null;
    at.x = x; at.y = y;
    if (state === 'pending' && Math.hypot(x - start.x, y - start.y) > cfg.slop) {
      state = 'drag';
      return { drag: true };
    }
    if (state === 'press') return { press: { x, y } };
    return null;
  }

  // Call every frame: a finger that stays put sends no events.
  function tick(t) {
    if (state === 'pending' && t - start.t >= cfg.holdTime) {
      state = 'press';
      return { press: { x: at.x, y: at.y } };
    }
    return null;
  }

  function up(pointerId, t) {
    fingers = Math.max(0, fingers - 1);
    let result = null;
    if (pointerId === id) {
      if (state === 'pending' && t - start.t <= cfg.tapTime) result = { tap: { x: start.x, y: start.y } };
      else if (state === 'press') result = { release: true };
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
      const r = this.gesture.down(e.pointerId, x, y, now());
      // Undecided: the camera waits. Two fingers: the camera's.
      ctx.camera?.holdOrbit?.(this.gesture.state === 'pending');
      this.handle(r);
    };
    this.move = (e) => {
      const [x, y] = place(e);
      this.handle(this.gesture.move(e.pointerId, x, y));
    };
    this.up = (e) => {
      this.handle(this.gesture.up(e.pointerId, now()));
      if (this.gesture.state !== 'press') ctx.camera?.holdOrbit?.(false);
    };
    this.tick = () => this.handle(this.gesture.tick(now()));

    el.addEventListener('pointerdown', this.down);
    el.addEventListener('pointermove', this.move);
    el.addEventListener('pointerup', this.up);
    el.addEventListener('pointercancel', this.up);
  },

  handle(r) {
    if (!r) return;
    const { ctx } = this;
    if (r.drag) ctx.camera?.holdOrbit?.(false); // a drag: the camera turns from here
    if (r.tap) {
      ctx.events.emit('touch:kick', {
        ...this.share(r.tap.x, r.tap.y), vx: 0, vy: 0, tap: true,
        strength: this.gesture.settings.tapStrength,
      });
    }
    if (r.press) this.poke(true, r.press.x, r.press.y);
    if (r.release && this.pressed) this.poke(false, this.gesture.at.x, this.gesture.at.y);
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
