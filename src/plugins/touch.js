// Touch plugin: one finger, one meaning. Each touch is decided once, then
// stays what it is until the finger lifts:
//
//   moves farther than slop          a drag: turns the view (camera.attachPointer), never hits
//   a drag that started on the face  also kicks the face along the finger on lifting
//     and is long and fast at the end  (kickLength, kickSpeed; fullSpeed = full strength)
//   lifts within tapTime, unmoved    a tap: hits the face where it touched down
//   stays put for holdTime           a press: dents the face, can drag the dent, never hits
//   a second finger                  the camera's (pinch zoom); the first finger's gesture ends
//
// Until a touch is decided the camera does not turn, so a tap never turns
// the view; once it is a drag the camera turns from there on.
// Turning sticks: a touch within dragGrace seconds of a drag's end can only
// turn the view again (no tap, no press), so a quick re-grab never hits.
// "On the face": within faceReach head radii of the head's middle.
//
// While the face shows an emotion after a hit (react:emotion until
// react:done), drags do not turn the view: the face follows the finger
// (touch:grab) and is thrown on lifting (from throwSpeed up; no length needed).
//
// Announcements (events it emits):
//   touch:kick  { u, v, tap: true, strength }   a tap, on lifting
//   touch:kick  { u, v, vx, vy, strength }      a fast long drag from the face, on lifting,
//                                               or any drag while the face is upset
//               vx, vy: finger speed (screen short sides a second, y down)
//   touch:poke  { u, v, down }                   a press, its moves, and its end
//   touch:grab  { u, v, down }                   an upset face dragged along, and let go
//               u, v: finger on the canvas, 0..1 from the top left
//
// Options: canvas (the element to listen on; default ctx.renderer?.canvas).
// Settings: config.impact.touch.

const DEFAULTS = {
  slop: 0.04, tapTime: 0.35, holdTime: 0.45, tapStrength: 0.7,
  faceReach: 1.3, kickLength: 0.15, kickSpeed: 0.8, fullSpeed: 3, window: 0.08, dragGrace: 0.8,
  throwSpeed: 0.3, minStrength: 0.5,
};

// Gesture logic without the DOM, so tests can feed it exact times.
// Positions in screen short sides, times in seconds.
// state: 'idle' | 'pending' (not decided yet) | 'drag' | 'press' | 'multi'
export function createGesture(settings = {}) {
  const cfg = { ...DEFAULTS, ...settings };
  let state = 'idle';
  let id = null;
  let fingers = 0;
  let face = false;
  let length = 0;
  let dragEnd = -Infinity; // when the last drag lifted
  let grace = false;        // this touch came right after a drag: it can only turn
  let throwing = false;     // this touch came while the face is upset: drags throw
  let upset = false;        // set from outside while the face shows an emotion
  const start = { x: 0, y: 0, t: 0 };
  const at = { x: 0, y: 0, t: 0 };
  const trail = []; // recent { x, y, t } of a drag, for its release speed

  // Each call returns what was decided or changed: null, { drag },
  // { tap: { x, y } }, { press: { x, y } }, { release } (a press ended),
  // { kick: { x, y, vx, vy, strength } } (a drag from the face lifted fast),
  // { grab: { x, y } } (an upset face dragged; its start comes with { drag }),
  // { letGo } (that drag ended; may come with { kick }).

  function down(pointerId, x, y, t, onFace = true) {
    fingers++;
    if (fingers > 1) {
      const was = state;
      state = 'multi';
      id = null;
      return was === 'press' || (was === 'drag' && throwing) ? { release: true } : null;
    }
    id = pointerId;
    throwing = upset;
    grace = !throwing && t - dragEnd < cfg.dragGrace;
    face = !!onFace || throwing;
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
      state = 'drag';
      length = Math.hypot(x - start.x, y - start.y);
      trail.push({ x, y, t });
      return throwing ? { drag: true, grab: { x, y } } : { drag: true };
    }
    if (state === 'drag') {
      length += Math.hypot(dx, dy);
      trail.push({ x, y, t });
      while (trail.length > 2 && trail[1].t < t - cfg.window) trail.shift();
      return throwing ? { grab: { x, y } } : null;
    }
    if (state === 'press') return { press: { x, y } };
    return null;
  }

  // Call every frame: a finger that stays put sends no events.
  function tick(t) {
    if (state === 'pending' && !grace && t - start.t >= cfg.holdTime) {
      state = 'press';
      return { press: { x: at.x, y: at.y } };
    }
    return null;
  }

  // Finger speed over the last moments of a drag, up to the lift at t.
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
      if (state === 'pending' && !grace && t - start.t <= cfg.tapTime) result = { tap: { x: start.x, y: start.y } };
      else if (state === 'press') result = { release: true };
      else if (state === 'drag') {
        if (!throwing) dragEnd = t;
        else result = { letGo: true };
        const { vx, vy } = release(t);
        const speed = Math.hypot(vx, vy);
        const least = throwing ? cfg.throwSpeed : cfg.kickSpeed;
        if (face && (throwing || length >= cfg.kickLength) && speed >= least) {
          const k = Math.min(1, Math.max(0, (speed - least) / Math.max(1e-6, cfg.fullSpeed - least)));
          result = { ...result, kick: { x: start.x, y: start.y, vx, vy, strength: cfg.minStrength + (1 - cfg.minStrength) * k } };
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
    down, move, tick, up, settings: cfg, at, start,
    get state() { return state; },
    get fingers() { return fingers; },
    get onFace() { return face; },
    get grace() { return grace; },
    get throwing() { return throwing; },
    get upset() { return upset; },
    set upset(on) { upset = !!on; },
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
    // Upset (after a hit, until the face is back to normal): drags throw.
    ctx.events.on('react:emotion', () => { this.gesture.upset = true; });
    ctx.events.on('react:done', () => { this.gesture.upset = false; });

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
      // Undecided: the camera waits (right after a drag it turns at once). Two fingers: the camera's.
      // While the face is upset a touch never turns the view.
      const g = this.gesture;
      ctx.camera?.holdOrbit?.(g.state === 'pending' && (!g.grace || g.throwing));
      this.handle(r);
    };
    this.move = (e) => {
      const [x, y] = place(e);
      this.handle(this.gesture.move(e.pointerId, x, y, now()));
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
    if (r.drag && !this.gesture.throwing) ctx.camera?.holdOrbit?.(false); // a drag: the camera turns from here
    if (r.tap) {
      ctx.events.emit('touch:kick', {
        ...this.share(r.tap.x, r.tap.y), vx: 0, vy: 0, tap: true,
        strength: this.gesture.settings.tapStrength,
      });
    }
    if (r.press) this.poke(true, r.press.x, r.press.y);
    if (r.release && this.pressed) this.poke(false, this.gesture.at.x, this.gesture.at.y);
    if (r.grab) {
      if (!this.grabbed) ctx.events.emit('touch:grab', { ...this.share(this.gesture.start.x, this.gesture.start.y), down: true });
      this.grabbed = true;
      ctx.events.emit('touch:grab', { ...this.share(r.grab.x, r.grab.y), down: true });
    }
    if (r.letGo || (r.release && this.grabbed)) this.letGo();
    if (r.kick) {
      const { x, y, vx, vy, strength } = r.kick;
      ctx.events.emit('touch:kick', { ...this.share(x, y), vx, vy, strength });
    }
  },

  letGo() {
    if (!this.grabbed) return;
    this.grabbed = false;
    this.ctx.events.emit('touch:grab', { ...this.share(this.gesture.at.x, this.gesture.at.y), down: false });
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
    this.letGo();
    const el = this.el;
    el.removeEventListener('pointerdown', this.down);
    el.removeEventListener('pointermove', this.move);
    el.removeEventListener('pointerup', this.up);
    el.removeEventListener('pointercancel', this.up);
    this.ctx.camera?.holdOrbit?.(false);
  },
};
