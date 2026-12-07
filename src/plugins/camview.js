// Camera view plugin: shows the webcam picture that facetrack.js reads, in
// one of three ways:
//   off    no picture
//   small  a small mirror-like preview in a corner
//   mask   the picture fills the screen and the dot face is drawn on top of
//          the real face, following where it is and how big it is
//
// Needs facetrack.js, a rig and a camera in the context, and the renderer's
// canvas, made with contextAttributes { alpha: true } so the picture can show
// through it in mask mode.
//
//   core.use(camview, { canvas: renderer.canvas, mode: 'small' })
//
// Commands:       camview:mode { mode }    'off', 'small' or 'mask'
// Announcements:  camview:changed { mode } after every change
//
// The fit in mask mode is a 2D one: the dot face is moved and scaled so its
// eyes sit on the real eyes. Head turns come from the rig itself.

import { SKIN, LAYOUT } from '../face/regions.js';

export const MODES = ['off', 'small', 'mask'];

// MediaPipe Face Mesh landmarks at the corners of each eye.
const EYE_CORNERS = [[33, 133], [362, 263]];

const SMALL_STYLE = {
  position: 'fixed', right: '8px', top: '8px', left: 'auto', bottom: 'auto',
  width: '140px', height: 'auto', objectFit: 'contain', border: '1px solid #6af',
  zIndex: '', display: 'block', pointerEvents: 'none',
};
const MASK_STYLE = {
  position: 'fixed', left: '0', top: '0', right: 'auto', bottom: 'auto',
  width: '100%', height: '100%', objectFit: 'cover', border: '0',
  zIndex: '', display: 'block', pointerEvents: 'none',
};

export default {
  name: 'camview',

  init(ctx) {
    this.ctx = ctx;
    this.canvas = ctx.options.canvas;
    if (!this.canvas) throw new Error('[dotface] camview needs { canvas }');
    this.mode = MODES.includes(ctx.options.mode) ? ctx.options.mode : 'small';
    this.smoothing = ctx.options.smoothing ?? 0.06; // seconds
    this.video = null;
    this.mirror = true;
    this.target = null; // { x, y, size } of the real eyes, in CSS pixels
    this.fit = null;    // { tx, ty, s }, smoothed canvas transform

    // The rig's two eye centres, bound like dots, so the rig can pose them
    // (head turn and nod included) the same way it poses the drawn face.
    const rig = ctx.rig;
    this.eyeRecords = new Float32Array(rig.recordSize * 2);
    [1, -1].forEach((side, i) => {
      rig.bind(this.eyeRecords, i * rig.recordSize, SKIN, side * LAYOUT.eye.center[0], LAYOUT.eye.center[1]);
    });
    this.eyes = new Float32Array(6); // posed eye centres, world units

    ctx.events.on('camview:mode', (e = {}) => this.set(e.mode));
    ctx.events.on('facetrack:status', ({ video }) => {
      if (video && video !== this.video) {
        this.video = video;
        this.apply();
      }
    });
    ctx.events.on('facetrack:mirror', (e = {}) => {
      this.mirror = e.on ?? !this.mirror;
      this.apply();
    });
    ctx.events.on('facetrack:frame', (e) => this.place(e));
    ctx.events.on('facetrack:face', ({ found }) => { if (!found) this.target = null; });
    this.apply();
  },

  set(mode) {
    if (!MODES.includes(mode) || mode === this.mode) return;
    this.mode = mode;
    this.fit = null;
    this.apply();
    this.ctx.events.emit('camview:changed', { mode });
  },

  // Styles the picture and the canvas for the current mode.
  apply() {
    const mask = this.mode === 'mask';
    const config = this.ctx.config;
    if (config.render) config.render.backgroundAlpha = mask ? 0 : 1;
    const canvas = this.canvas;
    canvas.style.position = mask ? 'relative' : '';
    if (!mask) canvas.style.transform = '';
    canvas.style.transformOrigin = '0 0';

    const video = this.video;
    if (!video?.style) return;
    if (this.mode === 'off') {
      video.style.display = 'none';
      return;
    }
    // In front of the body's background, behind the canvas (which comes later
    // in the page and is positioned too).
    if (video instanceof Node && document.body.firstChild !== video) document.body.prepend(video);
    Object.assign(video.style, mask ? MASK_STYLE : SMALL_STYLE);
    video.style.transform = this.mirror ? 'scaleX(-1)' : '';
  },

  // Where the real eyes are on screen, from the latest landmarks.
  place({ landmarks, pose, mirror, video }) {
    if (this.mode !== 'mask' || !landmarks || !video?.videoWidth) return;
    // The box the picture really fills. On phones 100vh and innerHeight can
    // differ from it (address bar), so measure instead of assuming.
    const box = video.getBoundingClientRect?.() ?? { left: 0, top: 0, width: innerWidth, height: innerHeight };
    const { left, top, width: W, height: H } = box;
    const k = Math.max(W / video.videoWidth, H / video.videoHeight); // object-fit: cover
    const ox = (W - video.videoWidth * k) / 2;
    const oy = (H - video.videoHeight * k) / 2;
    const screen = (p) => {
      const x = ox + p.x * video.videoWidth * k;
      return [left + (mirror ? W - x : x), top + oy + p.y * video.videoHeight * k];
    };
    const eyes = EYE_CORNERS.map(([a, b]) => {
      const [ax, ay] = screen(landmarks[a]);
      const [bx, by] = screen(landmarks[b]);
      return [(ax + bx) / 2, (ay + by) / 2];
    });
    // No correction for a turned head is needed here: the dot face turns too,
    // and its eyes come closer together on screen in the same way.
    this.target = {
      x: (eyes[0][0] + eyes[1][0]) / 2,
      y: (eyes[0][1] + eyes[1][1]) / 2,
      size: Math.hypot(eyes[0][0] - eyes[1][0], eyes[0][1] - eyes[1][1]),
    };
  },

  // Moves and scales the canvas so the dot face's eyes land on the real ones.
  afterRender(dt) {
    if (this.mode !== 'mask' || !this.target) return;
    const camera = this.ctx.camera;
    const canvas = this.canvas;
    const css = canvas.clientWidth / canvas.width; // device pixels -> CSS pixels
    // Where the dot face's eyes are this frame, with the head pose applied.
    // (Before, the resting eyes were used, which only matched a level head.)
    const e = this.eyes;
    this.ctx.rig.placeAll(e, this.eyeRecords, 2);
    const p = [0, 0, 0, 0];
    const q = [0, 0, 0, 0];
    if (!camera.project(p, e[0], e[1], e[2]) || !camera.project(q, e[3], e[4], e[5])) return;
    // The canvas's own place on the page, without the transform set below.
    const ox = canvas.offsetLeft || 0;
    const oy = canvas.offsetTop || 0;
    const mx = ((p[0] + q[0]) / 2) * css;
    const my = ((p[1] + q[1]) / 2) * css;
    const size = Math.hypot(p[0] - q[0], p[1] - q[1]) * css;
    if (size <= 0) return;

    const s = this.target.size / size;
    const goal = { tx: this.target.x - ox - s * mx, ty: this.target.y - oy - s * my, s };
    const k = this.smoothing > 0 && this.fit ? 1 - Math.exp(-dt / this.smoothing) : 1;
    this.fit ??= { ...goal };
    for (const key of ['tx', 'ty', 's']) this.fit[key] += (goal[key] - this.fit[key]) * k;
    const f = this.fit;
    canvas.style.transform = `translate(${f.tx.toFixed(1)}px, ${f.ty.toFixed(1)}px) scale(${f.s.toFixed(4)})`;
  },

  dispose() {
    this.mode = 'off';
    if (this.ctx.config.render) this.ctx.config.render.backgroundAlpha = 1;
    this.canvas.style.transform = '';
    this.canvas.style.position = '';
    if (this.video) this.video.style.display = 'none';
  },
};
